import mongoose from 'mongoose';
import Vendor from '../models/Vendor.js';
import VendorApplication from '../models/VendorApplication.js';
import { AppError } from '../middleware/errorMiddleware.js';
import { recordAuditLog } from '../utils/auditLogger.js';
import { sanitizeString } from '../validators/requestValidators.js';
import { detectDuplicateVendor } from '../services/duplicateDetectionService.js';
import { createVendorFromApprovedApplication } from '../services/workflowEngineService.js';

async function findApplicationOrThrow(idOrCode) {
  let app = null;
  if (mongoose.Types.ObjectId.isValid(idOrCode)) {
    app = await VendorApplication.findById(idOrCode);
  }
  if (!app) {
    app = await VendorApplication.findOne({
      applicationId: String(idOrCode).trim().toUpperCase(),
    });
  }
  if (!app) {
    throw new AppError('Vendor application not found.', 404);
  }
  return app;
}

export async function approveApplication(req, res, next) {
  try {
    const application = await findApplicationOrThrow(req.params.id);
    const reason = sanitizeString(req.body?.reason, 500);

    if (!reason || reason.length < 3) {
      throw new AppError('A manual approval reason is required.', 400);
    }

    if (application.submittedBy.toString() === req.user._id.toString()) {
      throw new AppError('Vendors or submitters cannot approve their own application.', 403);
    }

    // Enforce duplicate prevention
    const duplicateRes = await detectDuplicateVendor(application);
    if (duplicateRes.isDuplicate) {
      application.duplicateMatch = {
        isDuplicate: true,
        matchedVendor: duplicateRes.matchedVendor,
        matchedApplication: duplicateRes.matchedApplication,
        matchedReferenceCode: duplicateRes.matchedReferenceCode,
        matchedCompanyName: duplicateRes.matchedCompanyName,
        matchReasons: duplicateRes.matchReasons,
      };
      await application.save();

      throw new AppError(
        `Duplicate approval blocked: matches existing record ${duplicateRes.matchedReferenceCode} (${duplicateRes.matchedCompanyName}).`,
        409,
        duplicateRes.matchReasons
      );
    }

    const previousStatus = application.status;
    application.status = 'APPROVED';
    application.manualReviewRequired = false;
    application.reviewedBy = req.user._id;
    application.reviewNotes = reason;
    application.reviewedAt = new Date();
    application.decision = {
      ...(application.decision || {}),
      status: 'APPROVED',
      reason: `Manually approved by admin: ${reason}`,
      manualReviewRequired: false,
      recommendedAction: 'Vendor approved and onboarded.',
      decidedAt: new Date(),
    };
    await application.save();

    const vendor = await createVendorFromApprovedApplication(application, req.user);

    await recordAuditLog({
      application: application._id,
      applicationCode: application.applicationId,
      actor: req.user,
      action: 'ADMIN_APPROVED',
      previousStatus,
      newStatus: 'APPROVED',
      reason,
      details: { vendorCode: vendor.vendorCode },
    });

    await recordAuditLog({
      application: application._id,
      applicationCode: application.applicationId,
      actor: req.user,
      action: 'MANUAL_REVIEW_COMPLETED',
      previousStatus,
      newStatus: 'APPROVED',
      reason,
    });

    res.json({
      message: 'Application approved and vendor added to active directory.',
      application: application.toJSON(),
      vendor: vendor.toJSON(),
    });
  } catch (err) {
    next(err);
  }
}

export async function rejectApplication(req, res, next) {
  try {
    const application = await findApplicationOrThrow(req.params.id);
    const reason = sanitizeString(req.body?.reason, 500);

    if (!reason || reason.length < 3) {
      throw new AppError('A rejection reason is required.', 400);
    }

    const previousStatus = application.status;
    application.status = 'REJECTED';
    application.manualReviewRequired = false;
    application.reviewedBy = req.user._id;
    application.reviewNotes = reason;
    application.reviewedAt = new Date();
    application.decision = {
      ...(application.decision || {}),
      status: 'REJECTED',
      reason: `Manually rejected by admin: ${reason}`,
      manualReviewRequired: false,
      recommendedAction: 'Application rejected; notify vendor if applicable.',
      decidedAt: new Date(),
    };
    await application.save();

    await recordAuditLog({
      application: application._id,
      applicationCode: application.applicationId,
      actor: req.user,
      action: 'ADMIN_REJECTED',
      previousStatus,
      newStatus: 'REJECTED',
      reason,
    });

    await recordAuditLog({
      application: application._id,
      applicationCode: application.applicationId,
      actor: req.user,
      action: 'MANUAL_REVIEW_COMPLETED',
      previousStatus,
      newStatus: 'REJECTED',
      reason,
    });

    res.json({
      message: 'Application rejected.',
      application: application.toJSON(),
    });
  } catch (err) {
    next(err);
  }
}

export async function requestAdditionalInformation(req, res, next) {
  try {
    const application = await findApplicationOrThrow(req.params.id);
    const reason = sanitizeString(req.body?.reason, 500);

    if (!reason || reason.length < 3) {
      throw new AppError('Please provide a reason for requesting additional information.', 400);
    }

    const previousStatus = application.status;
    application.status = 'PENDING';
    application.manualReviewRequired = true;
    application.reviewedBy = req.user._id;
    application.reviewNotes = reason;
    application.reviewedAt = new Date();

    const customSubject = sanitizeString(req.body?.subject, 200);
    const customBody =
      typeof req.body?.body === 'string' && req.body.body.trim()
        ? req.body.body.trim().slice(0, 3000)
        : [
            `Dear ${application.contactPerson || 'Vendor'},`,
            '',
            `We reviewed your vendor onboarding submission (${application.applicationId}) for ${application.companyName}.`,
            '',
            'The following information requires attention:',
            '',
            `- ${reason}`,
            '',
            'Please submit the required information to continue the onboarding process.',
            '',
            'Regards,',
            'Procurement Team',
          ].join('\n');

    application.followUpMessage = {
      subject: customSubject || 'Additional Information Required for Vendor Onboarding',
      body: customBody,
      editedByAdmin: true,
      approvedToSend: false,
      updatedAt: new Date(),
    };

    await application.save();

    await recordAuditLog({
      application: application._id,
      applicationCode: application.applicationId,
      actor: req.user,
      action: 'INFO_REQUESTED',
      previousStatus,
      newStatus: 'PENDING',
      reason,
    });

    res.json({
      message: 'Additional information request recorded and follow-up message saved.',
      application: application.toJSON(),
    });
  } catch (err) {
    next(err);
  }
}

export async function updateFollowUpMessage(req, res, next) {
  try {
    const application = await findApplicationOrThrow(req.params.id);
    const subject = sanitizeString(req.body?.subject, 200);
    const body = typeof req.body?.body === 'string' ? req.body.body.trim().slice(0, 4000) : '';

    if (!subject || !body) {
      throw new AppError('Follow-up subject and body are required.', 400);
    }

    application.followUpMessage = {
      subject,
      body,
      editedByAdmin: true,
      approvedToSend: Boolean(req.body?.approvedToSend),
      updatedAt: new Date(),
    };
    await application.save();

    await recordAuditLog({
      application: application._id,
      applicationCode: application.applicationId,
      actor: req.user,
      action: 'FOLLOWUP_UPDATED',
      reason: 'Admin updated vendor follow-up message draft.',
    });

    res.json({
      message: 'Follow-up message updated.',
      followUpMessage: application.followUpMessage,
    });
  } catch (err) {
    next(err);
  }
}

export async function listApprovedVendors(req, res, next) {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 20));
    const skip = (page - 1) * limit;

    const [vendors, total] = await Promise.all([
      Vendor.find({}).sort({ createdAt: -1 }).skip(skip).limit(limit),
      Vendor.countDocuments({}),
    ]);

    res.json({
      vendors,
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
