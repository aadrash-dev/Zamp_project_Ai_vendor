import BusinessRule from '../models/BusinessRule.js';
import { ensureDefaultBusinessRules } from '../config/defaultRules.js';
import { AppError } from '../middleware/errorMiddleware.js';
import { sanitizeString } from '../validators/requestValidators.js';
import { recordAuditLog } from '../utils/auditLogger.js';

export async function listBusinessRules(_req, res, next) {
  try {
    await ensureDefaultBusinessRules();
    const rules = await BusinessRule.find({}).sort({ countryCode: 1 });
    res.json({ rules });
  } catch (err) {
    next(err);
  }
}

export async function upsertBusinessRule(req, res, next) {
  try {
    const countryCode = sanitizeString(req.params.countryCode || req.body?.countryCode, 15).toUpperCase();
    if (!countryCode || countryCode.length < 2) {
      throw new AppError('Valid countryCode is required.', 400);
    }

    const {
      countryName,
      taxIdLabel,
      taxIdPattern,
      taxIdExample,
      regNumberLabel,
      regNumberPattern,
      regNumberExample,
      bankCodeLabel,
      bankCodePattern,
      requiredDocumentCategories,
      autoApproveEnabled,
      strictNameMatch,
      isActive,
    } = req.body;

    try {
      if (taxIdPattern) new RegExp(taxIdPattern);
      if (regNumberPattern) new RegExp(regNumberPattern);
      if (bankCodePattern) new RegExp(bankCodePattern);
    } catch (regexErr) {
      throw new AppError(`Invalid regular expression pattern: ${regexErr.message}`, 400);
    }

    const update = {
      ...(countryName ? { countryName: sanitizeString(countryName, 100) } : {}),
      ...(taxIdLabel ? { taxIdLabel: sanitizeString(taxIdLabel, 100) } : {}),
      ...(taxIdPattern ? { taxIdPattern: String(taxIdPattern).trim() } : {}),
      ...(taxIdExample ? { taxIdExample: sanitizeString(taxIdExample, 100) } : {}),
      ...(regNumberLabel ? { regNumberLabel: sanitizeString(regNumberLabel, 100) } : {}),
      ...(regNumberPattern ? { regNumberPattern: String(regNumberPattern).trim() } : {}),
      ...(regNumberExample ? { regNumberExample: sanitizeString(regNumberExample, 100) } : {}),
      ...(bankCodeLabel ? { bankCodeLabel: sanitizeString(bankCodeLabel, 100) } : {}),
      ...(bankCodePattern ? { bankCodePattern: String(bankCodePattern).trim() } : {}),
      ...(Array.isArray(requiredDocumentCategories) ? { requiredDocumentCategories } : {}),
      ...(typeof autoApproveEnabled === 'boolean' ? { autoApproveEnabled } : {}),
      ...(typeof strictNameMatch === 'boolean' ? { strictNameMatch } : {}),
      ...(typeof isActive === 'boolean' ? { isActive } : {}),
    };

    const rule = await BusinessRule.findOneAndUpdate(
      { countryCode },
      { $set: update, $setOnInsert: { countryCode } },
      { new: true, upsert: true, runValidators: true }
    );

    await recordAuditLog({
      actor: req.user,
      action: 'BUSINESS_RULE_UPDATED',
      reason: `Updated onboarding business rule for ${countryCode}`,
      details: update,
    });

    res.json({
      message: `Business rule saved for ${rule.countryCode}.`,
      rule,
    });
  } catch (err) {
    next(err);
  }
}
