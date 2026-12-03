import mongoose from 'mongoose';
import VendorApplication from '../models/VendorApplication.js';
import VendorDocument from '../models/VendorDocument.js';
import WorkflowExecution from '../models/WorkflowExecution.js';
import AuditLog from '../models/AuditLog.js';
import { AppError } from '../middleware/errorMiddleware.js';
import { validateApplicationInput } from '../validators/requestValidators.js';
import { generateApplicationId } from '../utils/idGenerator.js';
import { getLast4, hashSensitiveValue, maskAccountNumber } from '../utils/masking.js';
import { normalizeCompanyName } from '../utils/normalize.js';
import { recordAuditLog } from '../utils/auditLogger.js';
import {
  createWorkflowExecutionRecord,
  executeOnboardingWorkflow,
} from '../services/workflowEngineService.js';

const VALID_CATEGORIES = new Set([
  'tax_certificate',
  'company_registration',
  'bank_proof',
  'compliance_other',
]);

async function findApplicationFlexible(idOrCode) {
  if (mongoose.Types.ObjectId.isValid(idOrCode)) {
    const byId = await VendorApplication.findById(idOrCode);
    if (byId) return byId;
  }
  return VendorApplication.findOne({ applicationId: String(idOrCode).trim().toUpperCase() });
}

export async function submitApplication(req, res, next) {
  try {
    const data = validateApplicationInput(req.body);

    // 1. Idempotency key check (prevents duplicate submission during concurrent requests)
    if (data.idempotencyKey) {
      const existingIdempotent = await VendorApplication.findOne({
        idempotencyKey: data.idempotencyKey,
      });
      if (existingIdempotent) {
        return res.status(200).json({
          message: 'Application already submitted for this request',
          application: existingIdempotent,
          deduplicated: true,
        });
      }
    }

    // 2. Rapid duplicate submission window guard (same user + tax ID within 30s)
    const thirtySecondsAgo = new Date(Date.now() - 30 * 1000);
    const recentSame = await VendorApplication.findOne({
      submittedBy: req.user._id,
      taxRegistrationNumber: data.taxRegistrationNumber,
      createdAt: { $gte: thirtySecondsAgo },
    });
    if (recentSame) {
      throw new AppError(
        `Duplicate rapid submission detected. Existing application ID: ${recentSame.applicationId}`,
        409
      );
    }

    const applicationId = generateApplicationId();

    const application = await VendorApplication.create({
      applicationId,
      submittedBy: req.user._id,
      companyName: data.companyName,
      normalizedCompanyName: normalizeCompanyName(data.companyName),
      companyEmail: data.companyEmail,
      contactPerson: data.contactPerson,
      phoneNumber: data.phoneNumber,
      country: data.country,
      companyRegistrationNumber: data.companyRegistrationNumber,
      taxRegistrationNumber: data.taxRegistrationNumber,
      bankDetails: {
        accountHolderName: data.accountHolderName,
        bankName: data.bankName,
        accountNumberMasked: maskAccountNumber(data.accountNumber),
        accountNumberLast4: getLast4(data.accountNumber),
        accountNumberHash: hashSensitiveValue(data.accountNumber),
        ifscOrSwift: data.ifscOrSwift,
      },
      status: 'SUBMITTED',
      ...(data.idempotencyKey ? { idempotencyKey: data.idempotencyKey } : {}),
    });

    await recordAuditLog({
      application: application._id,
      applicationCode: application.applicationId,
      actor: req.user,
      action: 'VENDOR_SUBMITTED',
      newStatus: 'SUBMITTED',
      reason: `Vendor application submitted for ${application.companyName}`,
    });

    res.status(201).json({
      message: 'Vendor application submitted successfully',
      application,
    });
  } catch (err) {
    // Handle race-condition duplicate on idempotencyKey unique index cleanly
    if (err.code === 11000 && err.keyPattern?.idempotencyKey && req.body?.idempotencyKey) {
      const existing = await VendorApplication.findOne({
        idempotencyKey: req.body.idempotencyKey,
      });
      if (existing) {
        return res.status(200).json({
          message: 'Application already submitted for this request',
          application: existing,
          deduplicated: true,
        });
      }
    }
    next(err);
  }
}

export async function listApplications(req, res, next) {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 15));
    const status = req.query.status ? String(req.query.status).toUpperCase() : '';
    const search = req.query.search ? String(req.query.search).trim() : '';

    const filter = {};
    if (req.user.role !== 'admin') {
      filter.submittedBy = req.user._id;
    }
    if (status && status !== 'ALL') {
      filter.status = status;
    }
    if (search) {
      const regex = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [
        { applicationId: regex },
        { companyName: regex },
        { taxRegistrationNumber: regex },
        { companyEmail: regex },
      ];
    }

    const [applications, total] = await Promise.all([
      VendorApplication.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .populate('submittedBy', 'name email role'),
      VendorApplication.countDocuments(filter),
    ]);

    res.json({
      applications,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit) || 1,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function getApplicationById(req, res, next) {
  try {
    const application = await findApplicationFlexible(req.params.id);
    if (!application) {
      throw new AppError('Vendor application not found', 404);
    }

    if (
      req.user.role !== 'admin' &&
      application.submittedBy.toString() !== req.user._id.toString()
    ) {
      throw new AppError('Forbidden: you cannot access another vendor application', 403);
    }

    const [documents, executions, auditLogs] = await Promise.all([
      VendorDocument.find({ application: application._id }).sort({ createdAt: -1 }),
      WorkflowExecution.find({ application: application._id }).sort({ createdAt: -1 }),
      AuditLog.find({ application: application._id }).sort({ createdAt: -1 }).limit(50),
    ]);

    res.json({
      application,
      documents,
      executions,
      auditLogs,
    });
  } catch (err) {
    next(err);
  }
}

export async function uploadDocuments(req, res, next) {
  try {
    const application = await findApplicationFlexible(req.params.id);
    if (!application) {
      throw new AppError('Vendor application not found', 404);
    }

    if (
      req.user.role !== 'admin' &&
      application.submittedBy.toString() !== req.user._id.toString()
    ) {
      throw new AppError('Forbidden: cannot upload documents to another vendor application', 403);
    }

    const files = req.files || (req.file ? [req.file] : []);
    if (!files.length) {
      throw new AppError('Please attach at least one PDF or image document.', 400);
    }

    let categories = req.body.categories;
    if (typeof categories === 'string') {
      try {
        categories = JSON.parse(categories);
      } catch {
        categories = [categories];
      }
    }
    const singleCategory = req.body.category;

    const createdDocs = [];
    for (let i = 0; i < files.length; i += 1) {
      const file = files[i];
      const rawCat =
        (Array.isArray(categories) ? categories[i] : singleCategory) || 'compliance_other';
      const category = VALID_CATEGORIES.has(rawCat) ? rawCat : 'compliance_other';

      const doc = await VendorDocument.create({
        application: application._id,
        applicationCode: application.applicationId,
        category,
        originalName: file.originalname,
        storedName: file.filename,
        mimeType: file.mimetype,
        sizeBytes: file.size,
        filePath: file.path,
        extractionStatus: 'PENDING',
      });
      createdDocs.push(doc);
    }

    await recordAuditLog({
      application: application._id,
      applicationCode: application.applicationId,
      actor: req.user,
      action: 'DOCUMENT_UPLOADED',
      reason: `Uploaded ${createdDocs.length} document(s): ${createdDocs
        .map((d) => `${d.category} (${d.originalName})`)
        .join(', ')}`,
    });

    res.status(201).json({
      message: `${createdDocs.length} document(s) uploaded successfully`,
      documents: createdDocs,
    });
  } catch (err) {
    next(err);
  }
}

export async function triggerOnboardingReview(req, res, next) {
  try {
    const application = await findApplicationFlexible(req.params.id);
    if (!application) {
      throw new AppError('Vendor application not found', 404);
    }

    if (
      req.user.role !== 'admin' &&
      application.submittedBy.toString() !== req.user._id.toString()
    ) {
      throw new AppError('Forbidden: cannot run review on another vendor application', 403);
    }

    const retryOfExecutionId = req.body?.retryOfExecutionId || '';
    const asyncMode = req.query.async === 'true' || req.body?.async === true;

    const execution = await createWorkflowExecutionRecord({
      application,
      actor: req.user,
      retryOfExecutionId,
    });

    if (asyncMode) {
      // Run asynchronously so client immediately receives executionId and subscribes to SSE
      setImmediate(() => {
        executeOnboardingWorkflow({
          executionId: execution.executionId,
          actor: req.user,
        }).catch((err) => {
          console.error('[Workflow] Async execution error:', err.message);
        });
      });

      return res.status(202).json({
        message: 'Onboarding workflow execution started',
        executionId: execution.executionId,
        execution,
      });
    }

    const result = await executeOnboardingWorkflow({
      executionId: execution.executionId,
      actor: req.user,
    });

    res.json({
      message: 'Onboarding workflow executed',
      executionId: execution.executionId,
      execution: result.execution,
      application: result.application,
      documents: result.documents,
    });
  } catch (err) {
    next(err);
  }
}

export async function downloadDocument(req, res, next) {
  try {
    const application = await findApplicationFlexible(req.params.id);
    if (!application) {
      throw new AppError('Vendor application not found', 404);
    }
    if (
      req.user.role !== 'admin' &&
      application.submittedBy.toString() !== req.user._id.toString()
    ) {
      throw new AppError('Forbidden: cannot access another vendor document', 403);
    }

    const doc = await VendorDocument.findOne({
      _id: req.params.docId,
      application: application._id,
    });
    if (!doc) {
      throw new AppError('Document not found', 404);
    }

    res.setHeader('Content-Type', doc.mimeType || 'application/octet-stream');
    res.setHeader(
      'Content-Disposition',
      `inline; filename="${doc.originalName.replace(/"/g, '')}"`
    );
    res.sendFile(doc.filePath, (err) => {
      if (err && !res.headersSent) {
        next(new AppError('Document file is unavailable on disk', 404));
      }
    });
  } catch (err) {
    next(err);
  }
}
