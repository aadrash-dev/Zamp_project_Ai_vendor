import { EventEmitter } from 'events';
import Vendor from '../models/Vendor.js';
import VendorApplication from '../models/VendorApplication.js';
import VendorDocument from '../models/VendorDocument.js';
import WorkflowExecution from '../models/WorkflowExecution.js';
import { processUploadedDocument } from './documentProcessorService.js';
import { detectDuplicateVendor } from './duplicateDetectionService.js';
import { evaluateVendorApplication } from './vendorValidationService.js';
import {
  generateDecisionExplanationWithAI,
  generateFollowUpDraftWithAI,
} from './aiService.js';
import { recordAuditLog } from '../utils/auditLogger.js';
import { generateExecutionId, generateVendorCode } from '../utils/idGenerator.js';
import { normalizeCompanyName, normalizeIdentifier } from '../utils/normalize.js';

const workflowBus = new EventEmitter();
workflowBus.setMaxListeners(100);

const STAGE_DEFINITIONS = [
  { stageNumber: 1, key: 'application_received', label: 'Application received' },
  { stageNumber: 2, key: 'validating_fields', label: 'Validating submitted fields' },
  { stageNumber: 3, key: 'processing_documents', label: 'Processing documents' },
  { stageNumber: 4, key: 'extracting_info', label: 'Extracting document information' },
  { stageNumber: 5, key: 'checking_duplicates', label: 'Checking duplicate vendors' },
  { stageNumber: 6, key: 'comparing_company', label: 'Comparing company information' },
  { stageNumber: 7, key: 'running_business_rules', label: 'Running business rules' },
  { stageNumber: 8, key: 'generating_decision', label: 'Generating decision' },
  { stageNumber: 9, key: 'workflow_completed', label: 'Workflow completed' },
];

export function subscribeToExecution(executionId, listener) {
  const channel = `execution:${executionId}`;
  workflowBus.on(channel, listener);
  return () => workflowBus.off(channel, listener);
}

function emitExecutionEvent(executionId, eventType, payload) {
  workflowBus.emit(`execution:${executionId}`, {
    type: eventType,
    timestamp: new Date().toISOString(),
    ...payload,
  });
}

function createInitialStages() {
  return STAGE_DEFINITIONS.map((s) => ({
    ...s,
    status: 'pending',
    startedAt: null,
    completedAt: null,
    result: '',
    error: '',
  }));
}

async function setStageState(execution, stageIndex, updates) {
  const stage = execution.stages[stageIndex];
  Object.assign(stage, updates);
  execution.markModified('stages');
  await execution.save();
  emitExecutionEvent(execution.executionId, 'stage_update', {
    executionId: execution.executionId,
    executionStatus: execution.status,
    stage: stage.toObject ? stage.toObject() : stage,
    stages: execution.stages,
  });
}

export async function createWorkflowExecutionRecord({
  application,
  actor = null,
  retryOfExecutionId = '',
}) {
  const previousCount = await WorkflowExecution.countDocuments({
    application: application._id,
  });

  const execution = await WorkflowExecution.create({
    executionId: generateExecutionId(),
    application: application._id,
    applicationCode: application.applicationId,
    triggeredBy: actor?._id || actor?.id || undefined,
    status: 'RUNNING',
    startedAt: new Date(),
    retryCount: retryOfExecutionId ? previousCount : 0,
    retryOfExecutionId,
    stages: createInitialStages(),
  });

  application.latestExecutionId = execution.executionId;
  application.status = 'PROCESSING';
  await application.save();

  await recordAuditLog({
    application: application._id,
    applicationCode: application.applicationId,
    executionId: execution.executionId,
    actor,
    action: 'REVIEW_STARTED',
    previousStatus: 'SUBMITTED',
    newStatus: 'PROCESSING',
    reason: retryOfExecutionId
      ? `Workflow retry started (previous: ${retryOfExecutionId})`
      : 'Automated onboarding workflow review started',
  });

  return execution;
}

/**
 * Upserts an active Vendor master record when an application is APPROVED.
 */
export async function createVendorFromApprovedApplication(application, actor = null) {
  const existingVendor = await Vendor.findOne({
    country: application.country,
    taxRegistrationNumber: normalizeIdentifier(application.taxRegistrationNumber),
  });

  if (existingVendor) {
    return existingVendor;
  }

  return Vendor.create({
    vendorCode: generateVendorCode(),
    companyName: application.companyName,
    normalizedCompanyName: normalizeCompanyName(application.companyName),
    businessEmail: application.companyEmail,
    phoneNumber: application.phoneNumber,
    country: application.country,
    taxRegistrationNumber: normalizeIdentifier(application.taxRegistrationNumber),
    companyRegistrationNumber: normalizeIdentifier(application.companyRegistrationNumber),
    bankDetails: {
      accountHolderName: application.bankDetails.accountHolderName,
      bankName: application.bankDetails.bankName,
      accountNumberMasked: application.bankDetails.accountNumberMasked,
      accountNumberLast4: application.bankDetails.accountNumberLast4,
      accountNumberHash: application.bankDetails.accountNumberHash,
      ifscOrSwift: application.bankDetails.ifscOrSwift || '',
    },
    status: 'ACTIVE',
    sourceApplication: application._id,
    sourceApplicationId: application.applicationId,
    approvedBy: actor?._id || actor?.id || undefined,
    approvedAt: new Date(),
  });
}

/**
 * Executes all 9 stages sequentially against real MongoDB models, document parsers,
 * duplicate detector, deterministic rule engine, and optional AI service.
 */
export async function executeOnboardingWorkflow({
  executionId,
  actor = null,
  simulateStageError = null,
}) {
  const execution = await WorkflowExecution.findOne({ executionId });
  if (!execution) {
    throw new Error(`Workflow execution ${executionId} not found`);
  }

  const application = await VendorApplication.findById(execution.application);
  if (!application) {
    throw new Error(`Application ${execution.application} not found`);
  }

  const previousStatus = application.status;

  try {
    // Stage 1: Application received
    await setStageState(execution, 0, {
      status: 'running',
      startedAt: new Date(),
    });
    await setStageState(execution, 0, {
      status: 'completed',
      completedAt: new Date(),
      result: `Application ${application.applicationId} loaded for ${application.companyName} (${application.country}).`,
    });

    // Stage 2: Validating submitted fields
    await setStageState(execution, 1, { status: 'running', startedAt: new Date() });
    if (simulateStageError === 2) {
      throw new Error('Simulated field validation failure');
    }
    const documents = await VendorDocument.find({ application: application._id });
    const hasMandatoryFields =
      application.companyName &&
      application.taxRegistrationNumber &&
      application.companyRegistrationNumber &&
      application.bankDetails?.accountHolderName;
    await setStageState(execution, 1, {
      status: hasMandatoryFields ? 'completed' : 'review',
      completedAt: new Date(),
      result: hasMandatoryFields
        ? `Submitted fields verified (${documents.length} attached document(s)).`
        : 'Some required application fields are missing.',
    });

    // Stage 3: Processing documents
    await setStageState(execution, 2, { status: 'running', startedAt: new Date() });
    const processedDocs = [];
    const docErrors = [];

    for (const doc of documents) {
      const processed = await processUploadedDocument(doc);
      doc.extractionStatus = processed.extractionStatus;
      doc.extractionMethod = processed.extractionMethod;
      doc.rawTextPreview = processed.rawTextPreview;
      doc.detectedCategory = processed.detectedCategory;
      doc.extractedData = processed.extractedData;
      doc.extractionError = processed.extractionError;
      doc.aiError = processed.aiError;
      await doc.save();
      processedDocs.push(doc);

      if (doc.extractionStatus !== 'COMPLETED') {
        docErrors.push(`${doc.originalName}: ${doc.extractionError}`);
      }
    }

    await setStageState(execution, 2, {
      status: docErrors.length > 0 || documents.length === 0 ? 'review' : 'completed',
      completedAt: new Date(),
      result:
        documents.length === 0
          ? 'No supporting documents uploaded.'
          : docErrors.length > 0
          ? `${documents.length - docErrors.length}/${documents.length} document(s) readable; ${docErrors.length} flagged for manual review.`
          : `Processed ${documents.length} uploaded document(s) successfully.`,
      error: docErrors.join(' | '),
    });

    // Stage 4: Extracting document information
    await setStageState(execution, 3, { status: 'running', startedAt: new Date() });
    const extractionSummary = processedDocs.map((d) => ({
      documentId: d._id,
      originalName: d.originalName,
      category: d.category,
      detectedCategory: d.detectedCategory,
      extractionStatus: d.extractionStatus,
      extractionMethod: d.extractionMethod,
      extractedData: d.extractedData,
      extractionError: d.extractionError,
      aiError: d.aiError,
    }));
    execution.aiExtractionResults = extractionSummary;

    const extractedCount = processedDocs.filter((d) => d.extractionStatus === 'COMPLETED').length;
    await setStageState(execution, 3, {
      status: extractedCount < processedDocs.length || processedDocs.length === 0 ? 'review' : 'completed',
      completedAt: new Date(),
      result: `Structured fields extracted from ${extractedCount}/${processedDocs.length} document(s).`,
    });

    // Stage 5: Checking duplicate vendors
    await setStageState(execution, 4, { status: 'running', startedAt: new Date() });
    const duplicateResult = await detectDuplicateVendor(application);
    application.duplicateMatch = {
      isDuplicate: duplicateResult.isDuplicate,
      matchedVendor: duplicateResult.matchedVendor || undefined,
      matchedApplication: duplicateResult.matchedApplication || undefined,
      matchedReferenceCode: duplicateResult.matchedReferenceCode || '',
      matchedCompanyName: duplicateResult.matchedCompanyName || '',
      matchReasons: duplicateResult.matchReasons || [],
    };
    await setStageState(execution, 4, {
      status: duplicateResult.isDuplicate
        ? 'failed'
        : duplicateResult.nameOnlyWarning
        ? 'review'
        : 'completed',
      completedAt: new Date(),
      result: duplicateResult.isDuplicate
        ? `Duplicate detected against ${duplicateResult.matchedReferenceCode}: ${duplicateResult.matchReasons.join(' ')}`
        : duplicateResult.nameOnlyWarning || 'No duplicate vendor or application found.',
    });

    // Stage 6: Comparing company information & Stage 7: Running business rules
    await setStageState(execution, 5, { status: 'running', startedAt: new Date() });
    const dupCheckObj = {
      ...duplicateResult,
      check: {
        code: 'DUPLICATE_DETECTION',
        name: 'Duplicate vendor check',
        status: duplicateResult.isDuplicate ? 'FAIL' : 'PASS',
        detail: duplicateResult.isDuplicate
          ? `Duplicate vendor detected (${duplicateResult.matchedReferenceCode} - ${duplicateResult.matchedCompanyName}): ${duplicateResult.matchReasons.join('; ')}`
          : 'No matching active vendor or prior non-rejected application found.',
      },
    };
    const { decision: evaluation, countryRule } = await evaluateVendorApplication(
      application,
      processedDocs,
      { duplicateResult: dupCheckObj }
    );
    evaluation.appliedRuleCountry = countryRule.countryCode;
    const companyChecks = evaluation.checks.filter((c) =>
      ['DOC_COMPANY_NAME_CONSISTENCY', 'DOC_TAX_ID_CONSISTENCY', 'BANK_HOLDER_CONSISTENCY'].includes(c.code)
    );
    const hasComparisonIssue = companyChecks.some((c) => c.status !== 'PASS');
    await setStageState(execution, 5, {
      status: hasComparisonIssue ? 'review' : 'completed',
      completedAt: new Date(),
      result: companyChecks.map((c) => `${c.name}: ${c.status}`).join(' | '),
    });

    // Stage 7: Running business rules
    await setStageState(execution, 6, { status: 'running', startedAt: new Date() });
    execution.validationResults = evaluation;
    await setStageState(execution, 6, {
      status:
        evaluation.status === 'REJECTED'
          ? 'failed'
          : evaluation.status === 'PENDING'
          ? 'review'
          : 'completed',
      completedAt: new Date(),
      result: `Applied ${evaluation.appliedRuleCountry} country rules: ${evaluation.checks.filter((c) => c.status === 'PASS').length}/${evaluation.checks.length} checks passed.`,
    });

    // Stage 8: Generating decision
    await setStageState(execution, 7, { status: 'running', startedAt: new Date() });
    const explanationResult = await generateDecisionExplanationWithAI(evaluation);

    const finalDecision = {
      status: evaluation.status,
      reason: evaluation.reason,
      checks: evaluation.checks,
      failedChecks: evaluation.failedChecks,
      warnings: evaluation.warnings,
      missingInformation: evaluation.missingInformation,
      recommendedAction: evaluation.recommendedAction,
      manualReviewRequired: evaluation.manualReviewRequired,
      aiExplanation: explanationResult.explanation,
      decidedAt: new Date(),
    };

    application.status = evaluation.status;
    application.riskLevel = evaluation.riskLevel;
    application.manualReviewRequired = evaluation.manualReviewRequired;
    application.decision = finalDecision;

    if (evaluation.status === 'PENDING') {
      const followUp = await generateFollowUpDraftWithAI(application, evaluation);
      application.followUpMessage = {
        subject: followUp.subject,
        body: followUp.body,
        editedByAdmin: false,
        approvedToSend: false,
        updatedAt: new Date(),
      };
    }

    if (evaluation.status === 'APPROVED') {
      await createVendorFromApprovedApplication(application, actor);
    }

    await application.save();
    execution.finalDecision = finalDecision;

    await setStageState(execution, 7, {
      status:
        evaluation.status === 'REJECTED'
          ? 'failed'
          : evaluation.status === 'PENDING'
          ? 'review'
          : 'completed',
      completedAt: new Date(),
      result: `Decision assigned: ${evaluation.status} — ${evaluation.reason}`,
    });

    // Stage 9: Workflow completed
    await setStageState(execution, 8, { status: 'running', startedAt: new Date() });
    execution.status = 'COMPLETED';
    execution.completedAt = new Date();
    await setStageState(execution, 8, {
      status: 'completed',
      completedAt: new Date(),
      result: `Onboarding workflow finished with final status ${evaluation.status}.`,
    });

    await recordAuditLog({
      application: application._id,
      applicationCode: application.applicationId,
      executionId: execution.executionId,
      actor,
      action: 'VALIDATION_COMPLETED',
      previousStatus,
      newStatus: evaluation.status,
      reason: evaluation.reason,
      details: {
        checksCount: evaluation.checks.length,
        manualReviewRequired: evaluation.manualReviewRequired,
      },
    });

    if (previousStatus !== evaluation.status) {
      await recordAuditLog({
        application: application._id,
        applicationCode: application.applicationId,
        executionId: execution.executionId,
        actor,
        action: 'STATUS_CHANGED',
        previousStatus,
        newStatus: evaluation.status,
        reason: evaluation.reason,
      });
    }

    emitExecutionEvent(execution.executionId, 'workflow_completed', {
      executionId: execution.executionId,
      executionStatus: execution.status,
      finalDecision,
      applicationStatus: application.status,
    });

    return { execution, application, documents: processedDocs };
  } catch (err) {
    execution.status = 'FAILED';
    execution.completedAt = new Date();
    execution.errorDetails = err.message || 'Workflow execution failed';

    const runningIdx = execution.stages.findIndex((s) => s.status === 'running');
    if (runningIdx >= 0) {
      execution.stages[runningIdx].status = 'failed';
      execution.stages[runningIdx].completedAt = new Date();
      execution.stages[runningIdx].error = execution.errorDetails;
      execution.markModified('stages');
    }
    await execution.save();

    application.status = 'PENDING';
    application.manualReviewRequired = true;
    await application.save();

    emitExecutionEvent(execution.executionId, 'workflow_failed', {
      executionId: execution.executionId,
      executionStatus: 'FAILED',
      error: execution.errorDetails,
      stages: execution.stages,
    });

    return { execution, application, error: execution.errorDetails };
  }
}
