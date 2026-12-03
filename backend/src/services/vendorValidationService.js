import BusinessRule from '../models/BusinessRule.js';
import Vendor from '../models/Vendor.js';
import VendorApplication from '../models/VendorApplication.js';
import { DEFAULT_COUNTRY_RULES } from '../config/defaultRules.js';
import {
  compareEntityNames,
  normalizeCompanyName,
  normalizeIdentifier,
} from '../utils/normalize.js';

const CATEGORY_LABELS = {
  tax_certificate: 'Tax registration certificate',
  company_registration: 'Company registration certificate',
  bank_proof: 'Bank proof document',
  compliance_other: 'Compliance document',
};

export async function getCountryRule(countryCode = 'DEFAULT') {
  const code = String(countryCode || 'DEFAULT').toUpperCase().trim();
  let rule = await BusinessRule.findOne({ countryCode: code, isActive: true }).lean();
  if (!rule) {
    rule = await BusinessRule.findOne({ countryCode: 'DEFAULT', isActive: true }).lean();
  }
  if (!rule) {
    rule =
      DEFAULT_COUNTRY_RULES.find((r) => r.countryCode === code) ||
      DEFAULT_COUNTRY_RULES.find((r) => r.countryCode === 'DEFAULT');
  }
  return rule;
}

export function checkRequiredFields(application) {
  const missing = [];
  const required = [
    ['companyName', 'Company legal name'],
    ['companyEmail', 'Company email'],
    ['contactPerson', 'Contact person'],
    ['phoneNumber', 'Phone number'],
    ['country', 'Country'],
    ['companyRegistrationNumber', 'Company registration number'],
    ['taxRegistrationNumber', 'Tax registration number'],
  ];

  for (const [field, label] of required) {
    if (!application?.[field] || !String(application[field]).trim()) {
      missing.push(label);
    }
  }

  const bank = application?.bankDetails || {};
  if (!bank.accountHolderName || !String(bank.accountHolderName).trim()) {
    missing.push('Bank account holder name');
  }
  if (!bank.bankName || !String(bank.bankName).trim()) {
    missing.push('Bank name');
  }
  if (!bank.accountNumberLast4) {
    missing.push('Bank account number');
  }

  return {
    passed: missing.length === 0,
    missing,
    check: {
      code: 'REQUIRED_FIELDS',
      name: 'Required fields',
      status: missing.length === 0 ? 'PASS' : 'REVIEW',
      detail:
        missing.length === 0
          ? 'All mandatory company and banking fields are present.'
          : `Missing fields: ${missing.join(', ')}`,
    },
  };
}

export function validateTaxIdFormat(taxId, countryRule) {
  const normalized = normalizeIdentifier(taxId);
  if (!normalized) {
    return {
      status: 'FAIL',
      detail: 'Tax registration number is missing.',
    };
  }

  const regex = new RegExp(countryRule.taxIdPattern);
  const valid = regex.test(normalized);
  return {
    status: valid ? 'PASS' : 'FAIL',
    detail: valid
      ? `${countryRule.taxIdLabel || 'Tax ID'} (${normalized}) matches ${countryRule.countryName} format.`
      : `${countryRule.taxIdLabel || 'Tax ID'} "${normalized}" does not match ${countryRule.countryName} expected format (e.g., ${countryRule.taxIdExample}).`,
  };
}

export function validateRegistrationNumberFormat(regNum, countryRule) {
  const normalized = normalizeIdentifier(regNum);
  if (!normalized) {
    return {
      status: 'FAIL',
      detail: 'Company registration number is missing.',
    };
  }

  const regex = new RegExp(countryRule.regNumberPattern);
  const valid = regex.test(normalized);
  return {
    status: valid ? 'PASS' : 'FAIL',
    detail: valid
      ? `${countryRule.regNumberLabel || 'Registration number'} (${normalized}) matches ${countryRule.countryName} format.`
      : `${countryRule.regNumberLabel || 'Registration number'} "${normalized}" does not match ${countryRule.countryName} expected format (e.g., ${countryRule.regNumberExample}).`,
  };
}

export function validateBankCodeFormat(ifscOrSwift, countryRule) {
  const normalized = normalizeIdentifier(ifscOrSwift);
  if (!normalized) {
    return {
      status: 'WARN',
      detail: `${countryRule.bankCodeLabel || 'IFSC/SWIFT'} was not provided.`,
    };
  }
  const regex = new RegExp(countryRule.bankCodePattern || '^[A-Z0-9-]{6,15}$');
  const valid = regex.test(normalized);
  return {
    status: valid ? 'PASS' : 'REVIEW',
    detail: valid
      ? `${countryRule.bankCodeLabel || 'Bank code'} format verified.`
      : `${countryRule.bankCodeLabel || 'Bank code'} "${normalized}" has an unusual format and requires verification.`,
  };
}

export function validateRequiredDocuments(documents = [], countryRule) {
  const requiredCategories = countryRule.requiredDocumentCategories || [
    'tax_certificate',
    'company_registration',
    'bank_proof',
  ];
  const presentCategories = new Set(documents.map((d) => d.category));
  const missingCategories = requiredCategories.filter((cat) => !presentCategories.has(cat));
  const missingLabels = missingCategories.map((cat) => `${CATEGORY_LABELS[cat] || cat} is missing`);

  return {
    passed: missingCategories.length === 0,
    missingCategories,
    missingLabels,
    check: {
      code: 'REQUIRED_DOCUMENTS',
      name: 'Required documents',
      status: missingCategories.length === 0 ? 'PASS' : 'REVIEW',
      detail:
        missingCategories.length === 0
          ? `All ${requiredCategories.length} required document categories uploaded.`
          : `Missing required documents: ${missingCategories
              .map((c) => CATEGORY_LABELS[c] || c)
              .join(', ')}.`,
    },
  };
}

export function validateDocumentReadability(documents = []) {
  const unreadable = documents.filter(
    (d) => d.extractionStatus === 'FAILED' || d.extractionStatus === 'MANUAL_REVIEW'
  );

  if (unreadable.length === 0 && documents.length > 0) {
    return {
      passed: true,
      unreadableDocs: [],
      check: {
        code: 'DOCUMENT_EXTRACTION',
        name: 'Document readability & extraction',
        status: 'PASS',
        detail: `Successfully extracted structured text from all ${documents.length} uploaded document(s).`,
      },
    };
  }

  if (documents.length === 0) {
    return {
      passed: false,
      unreadableDocs: [],
      check: {
        code: 'DOCUMENT_EXTRACTION',
        name: 'Document readability & extraction',
        status: 'REVIEW',
        detail: 'No supporting documents have been uploaded yet.',
      },
    };
  }

  return {
    passed: false,
    unreadableDocs: unreadable,
    check: {
      code: 'DOCUMENT_EXTRACTION',
      name: 'Document readability & extraction',
      status: 'REVIEW',
      detail: `${unreadable.length} document(s) could not be reliably extracted (${unreadable
        .map((d) => `${d.originalName}: ${d.extractionError || 'manual review required'}`)
        .join('; ')}).`,
    },
  };
}

export function validateDocumentConsistency(application, documents = []) {
  const readableDocs = documents.filter((d) => d.extractionStatus === 'COMPLETED');
  const nameMismatches = [];
  const taxMismatches = [];

  for (const doc of readableDocs) {
    const ext = doc.extractedData || {};
    if (ext.companyName) {
      const cmp = compareEntityNames(application.companyName, ext.companyName);
      if (!cmp.matched) {
        nameMismatches.push(
          `${doc.originalName} shows "${ext.companyName}" vs submitted "${application.companyName}"`
        );
      }
    }

    if (ext.taxId) {
      const submittedTax = normalizeIdentifier(application.taxRegistrationNumber);
      const docTax = normalizeIdentifier(ext.taxId);
      if (submittedTax && docTax && submittedTax !== docTax) {
        taxMismatches.push(`${doc.originalName} shows Tax ID "${docTax}" vs submitted "${submittedTax}"`);
      }
    }
  }

  const companyNameCheck = {
    code: 'DOC_COMPANY_NAME_CONSISTENCY',
    name: 'Document company name consistency',
    status: nameMismatches.length === 0 ? 'PASS' : 'REVIEW',
    detail:
      nameMismatches.length === 0
        ? readableDocs.length > 0
          ? 'Extracted company names across readable documents match the submitted legal name.'
          : 'No readable documents available to cross-check company name.'
        : `Company name discrepancy detected: ${nameMismatches.join('; ')}`,
  };

  const taxIdCheck = {
    code: 'DOC_TAX_ID_CONSISTENCY',
    name: 'Document tax ID consistency',
    status: taxMismatches.length === 0 ? 'PASS' : 'REVIEW',
    detail:
      taxMismatches.length === 0
        ? readableDocs.length > 0
          ? 'Extracted Tax IDs match the submitted tax registration number.'
          : 'No readable documents available to cross-check Tax ID.'
        : `Tax ID discrepancy detected: ${taxMismatches.join('; ')}`,
  };

  return { companyNameCheck, taxIdCheck, nameMismatches, taxMismatches };
}

export function validateBankHolderConsistency(application, documents = []) {
  const accountHolder = application?.bankDetails?.accountHolderName || '';
  const companyName = application?.companyName || '';

  const holderVsCompany = compareEntityNames(companyName, accountHolder);

  // Also check extracted accountHolderName from any readable bank_proof document
  const bankProofDoc = documents.find(
    (d) => d.category === 'bank_proof' && d.extractionStatus === 'COMPLETED' && d.extractedData?.accountHolderName
  );

  let proofMismatch = '';
  if (bankProofDoc) {
    const holderVsDoc = compareEntityNames(
      accountHolder,
      bankProofDoc.extractedData.accountHolderName
    );
    if (!holderVsDoc.matched) {
      proofMismatch = `Bank proof document lists "${bankProofDoc.extractedData.accountHolderName}" vs submitted "${accountHolder}".`;
    }
  }

  if (!holderVsCompany.matched || proofMismatch) {
    const reasons = [];
    if (!holderVsCompany.matched) {
      reasons.push(
        `Submitted bank account holder ("${accountHolder}") does not match registered company name ("${companyName}").`
      );
    }
    if (proofMismatch) {
      reasons.push(proofMismatch);
    }
    return {
      passed: false,
      check: {
        code: 'BANK_HOLDER_CONSISTENCY',
        name: 'Bank holder consistency',
        status: 'REVIEW',
        detail: reasons.join(' '),
      },
    };
  }

  return {
    passed: true,
    check: {
      code: 'BANK_HOLDER_CONSISTENCY',
      name: 'Bank holder consistency',
      status: 'PASS',
      detail: 'Bank account holder name is consistent with the registered company legal name.',
    },
  };
}

/**
 * Duplicate vendor detection across active Vendor directory and non-rejected VendorApplications.
 */
export async function detectDuplicateVendor(application) {
  const normName = normalizeCompanyName(application.companyName);
  const normTax = normalizeIdentifier(application.taxRegistrationNumber);
  const normReg = normalizeIdentifier(application.companyRegistrationNumber);
  const country = String(application.country || '').toUpperCase().trim();

  const matchReasons = [];
  let matchedVendor = null;
  let matchedApplication = null;

  const vendorMatch = await Vendor.findOne({
    $or: [
      { country, taxRegistrationNumber: normTax },
      { country, companyRegistrationNumber: normReg },
      { normalizedCompanyName: normName },
    ],
  }).lean();

  if (vendorMatch) {
    matchedVendor = vendorMatch;
    if (vendorMatch.taxRegistrationNumber === normTax && vendorMatch.country === country) {
      matchReasons.push(`Matching tax registration number (${normTax}) in active vendor ${vendorMatch.vendorCode}`);
    }
    if (vendorMatch.companyRegistrationNumber === normReg && vendorMatch.country === country) {
      matchReasons.push(`Matching company registration number (${normReg}) in active vendor ${vendorMatch.vendorCode}`);
    }
    if (vendorMatch.normalizedCompanyName === normName) {
      matchReasons.push(`Matching normalized company name ("${normName}") with active vendor ${vendorMatch.companyName}`);
    }
  }

  if (!matchedVendor) {
    const appQuery = {
      _id: { $ne: application._id },
      status: { $ne: 'REJECTED' },
      $or: [
        { country, taxRegistrationNumber: normTax },
        { country, companyRegistrationNumber: normReg },
        { normalizedCompanyName: normName },
      ],
    };

    const priorApp = await VendorApplication.findOne(appQuery).sort({ createdAt: 1 }).lean();
    if (priorApp) {
      matchedApplication = priorApp;
      if (priorApp.taxRegistrationNumber === normTax && priorApp.country === country) {
        matchReasons.push(`Matching tax ID (${normTax}) in existing application ${priorApp.applicationId}`);
      }
      if (priorApp.companyRegistrationNumber === normReg && priorApp.country === country) {
        matchReasons.push(`Matching registration number (${normReg}) in existing application ${priorApp.applicationId}`);
      }
      if (priorApp.normalizedCompanyName === normName) {
        matchReasons.push(`Matching normalized company name ("${normName}") in existing application ${priorApp.applicationId}`);
      }
    }
  }

  const isDuplicate = Boolean(matchedVendor || matchedApplication);
  const referenceCode = matchedVendor?.vendorCode || matchedApplication?.applicationId || '';
  const matchedCompanyName = matchedVendor?.companyName || matchedApplication?.companyName || '';

  return {
    isDuplicate,
    matchedVendor: matchedVendor?._id || null,
    matchedApplication: matchedApplication?._id || null,
    matchedReferenceCode: referenceCode,
    matchedCompanyName,
    matchedVendorStatus: matchedVendor?.status || null,
    matchReasons,
    check: {
      code: 'DUPLICATE_DETECTION',
      name: 'Duplicate vendor check',
      status: isDuplicate ? 'FAIL' : 'PASS',
      detail: isDuplicate
        ? `Duplicate vendor detected (${referenceCode} - ${matchedCompanyName}): ${matchReasons.join('; ')}`
        : 'No matching active vendor or prior non-rejected application found.',
    },
  };
}

export function generateFollowUpDraft(application, decision) {
  const items = [];
  if (Array.isArray(decision.missingInformation)) {
    for (const item of decision.missingInformation) {
      items.push(item);
    }
  }
  for (const chk of decision.checks || []) {
    if (chk.status === 'REVIEW' && chk.detail && !items.includes(chk.detail)) {
      items.push(chk.detail);
    }
  }

  const bulletList =
    items.length > 0
      ? items.map((line) => `- ${line}`).join('\n')
      : '- Additional compliance verification is required for your submission.';

  const subject = 'Additional Information Required for Vendor Onboarding';
  const body = [
    `Dear ${application.contactPerson || 'Vendor'},`,
    '',
    `We have reviewed your onboarding submission (${application.applicationId}) for ${application.companyName}.`,
    '',
    'The following information requires attention:',
    '',
    bulletList,
    '',
    'Please submit the required information to continue the onboarding process.',
    '',
    'Regards,',
    'Procurement Team',
  ].join('\n');

  return { subject, body };
}

/**
 * Deterministic onboarding decision engine.
 * Combines checks A-I and outputs APPROVED, PENDING, or REJECTED with full explanation.
 */
export async function evaluateVendorApplication(application, documents = [], options = {}) {
  const countryRule = options.countryRule || (await getCountryRule(application.country));

  // A. Required fields
  const reqFieldsRes = checkRequiredFields(application);

  // B. Tax ID format
  const taxFormatRes = validateTaxIdFormat(application.taxRegistrationNumber, countryRule);
  const taxCheck = {
    code: 'TAX_ID_FORMAT',
    name: `${countryRule.taxIdLabel || 'Tax ID'} format`,
    status: taxFormatRes.status,
    detail: taxFormatRes.detail,
  };

  // C. Company registration format
  const regFormatRes = validateRegistrationNumberFormat(
    application.companyRegistrationNumber,
    countryRule
  );
  const regCheck = {
    code: 'REG_NUMBER_FORMAT',
    name: `${countryRule.regNumberLabel || 'Company registration'} format`,
    status: regFormatRes.status,
    detail: regFormatRes.detail,
  };

  // Bank code format check (advisory / review)
  const bankCodeRes = validateBankCodeFormat(application?.bankDetails?.ifscOrSwift, countryRule);
  const bankCodeCheck = {
    code: 'BANK_CODE_FORMAT',
    name: `${countryRule.bankCodeLabel || 'Bank code'} format`,
    status: bankCodeRes.status,
    detail: bankCodeRes.detail,
  };

  // D. Required documents
  const reqDocsRes = validateRequiredDocuments(documents, countryRule);

  // Document extraction & readability
  const readabilityRes = validateDocumentReadability(documents);

  // E & F. Document consistency
  const consistencyRes = validateDocumentConsistency(application, documents);

  // G. Bank holder consistency
  const bankHolderRes = validateBankHolderConsistency(application, documents);

  // H. Duplicate detection
  const duplicateRes = options.duplicateResult || (await detectDuplicateVendor(application));

  // I. Vendor status & compliance check
  const complianceCheck = {
    code: 'VENDOR_STATUS_COMPLIANCE',
    name: 'Vendor compliance status',
    status:
      duplicateRes.matchedVendorStatus === 'SUSPENDED' ||
      duplicateRes.matchedVendorStatus === 'INACTIVE'
        ? 'FAIL'
        : 'PASS',
    detail:
      duplicateRes.matchedVendorStatus === 'SUSPENDED'
        ? `Matched vendor ${duplicateRes.matchedReferenceCode} is currently SUSPENDED.`
        : 'No vendor blacklist or suspension flags detected.',
  };

  const checks = [
    reqFieldsRes.check,
    taxCheck,
    regCheck,
    bankCodeCheck,
    reqDocsRes.check,
    readabilityRes.check,
    consistencyRes.companyNameCheck,
    consistencyRes.taxIdCheck,
    bankHolderRes.check,
    duplicateRes.check,
    complianceCheck,
  ];

  const failedChecks = checks.filter((c) => c.status === 'FAIL').map((c) => `${c.name}: ${c.detail}`);
  const reviewChecks = checks.filter((c) => c.status === 'REVIEW');
  const warnings = checks.filter((c) => c.status === 'WARN').map((c) => c.detail);

  const missingInformation = [
    ...reqFieldsRes.missing.map((f) => `${f} is missing.`),
    ...reqDocsRes.missingLabels,
  ];
  for (const badDoc of readabilityRes.unreadableDocs) {
    missingInformation.push(
      `Readable replacement needed for "${badDoc.originalName}" (${badDoc.extractionError || 'could not be parsed'}).`
    );
  }

  let status = 'APPROVED';
  let reason = 'All required fields, documents, consistency checks, and compliance rules passed.';
  let recommendedAction = 'Vendor approved and added to active vendor directory.';
  let manualReviewRequired = false;
  let riskLevel = 'LOW';

  if (failedChecks.length > 0) {
    status = 'REJECTED';
    reason = checks.find((c) => c.status === 'FAIL')?.detail || failedChecks[0];
    recommendedAction = duplicateRes.isDuplicate
      ? `Block duplicate onboarding and reference existing record ${duplicateRes.matchedReferenceCode}.`
      : 'Reject application or ask vendor to re-apply with valid tax/registration identifiers.';
    manualReviewRequired = false;
    riskLevel = 'HIGH';
  } else if (reviewChecks.length > 0 || !countryRule.autoApproveEnabled) {
    status = 'PENDING';
    manualReviewRequired = true;
    riskLevel = reviewChecks.length >= 2 ? 'HIGH' : 'MEDIUM';

    if (reviewChecks.length > 0) {
      reason = reviewChecks.map((c) => c.detail).join(' ');
      if (!bankHolderRes.passed) {
        recommendedAction = 'Verify bank ownership manually or request updated bank proof.';
      } else if (!reqDocsRes.passed) {
        recommendedAction = 'Request missing compliance documents from the vendor.';
      } else if (!readabilityRes.passed) {
        recommendedAction = 'Request a readable document or perform manual visual inspection.';
      } else {
        recommendedAction = 'Review flagged inconsistencies before manual approval.';
      }
    } else {
      reason = `Auto-approval is disabled for ${countryRule.countryName}; manual procurement sign-off required.`;
      recommendedAction = 'Complete final manual review in the Admin Dashboard.';
    }
  }

  const decision = {
    status,
    reason,
    checks,
    failedChecks,
    warnings,
    missingInformation,
    recommendedAction,
    manualReviewRequired,
    riskLevel,
  };

  const followUpDraft = status === 'PENDING' ? generateFollowUpDraft(application, decision) : null;

  return {
    decision,
    duplicateResult: duplicateRes,
    countryRule,
    followUpDraft,
  };
}
