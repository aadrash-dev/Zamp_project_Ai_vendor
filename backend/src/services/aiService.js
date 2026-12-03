import env from '../config/env.js';
import { scrubSensitiveNumbers } from '../utils/masking.js';

const ALLOWED_DOC_TYPES = new Set([
  'tax_certificate',
  'company_registration',
  'bank_proof',
  'compliance_other',
  'unknown',
]);

async function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Low-level Gemini REST API caller with AbortController timeout and bounded retries.
 * Injectable fetchFn allows deterministic testing of retries and timeout fallback.
 */
export async function callGeminiJson(prompt, options = {}) {
  const apiKey = options.apiKey ?? env.geminiApiKey;
  const model = options.model ?? env.geminiModel;
  const timeoutMs = options.timeoutMs ?? env.aiTimeoutMs;
  const maxRetries = options.maxRetries ?? env.aiMaxRetries;
  const fetchFn = options.fetchFn ?? fetch;

  if (!apiKey) {
    return {
      ok: false,
      skipped: true,
      error: 'GEMINI_API_KEY not configured; using deterministic fallback.',
      data: null,
    };
  }

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;

  let lastError = 'Unknown AI API error';

  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetchFn(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.1,
            responseMimeType: 'application/json',
          },
        }),
      });

      clearTimeout(timer);

      if (!response.ok) {
        const errBody = await response.text().catch(() => '');
        throw new Error(`AI API HTTP ${response.status}: ${errBody.slice(0, 200)}`);
      }

      const payload = await response.json();
      const rawText = payload?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!rawText || typeof rawText !== 'string') {
        throw new Error('AI API returned an empty or malformed response.');
      }

      const parsed = JSON.parse(rawText);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('AI JSON output must be a structured object.');
      }

      return { ok: true, skipped: false, data: parsed, error: '' };
    } catch (err) {
      clearTimeout(timer);
      lastError =
        err.name === 'AbortError'
          ? `AI API request timed out after ${timeoutMs}ms`
          : err.message || 'AI API call failed';

      if (attempt < maxRetries) {
        await sleep(250 * (attempt + 1));
      }
    }
  }

  return { ok: false, skipped: false, data: null, error: lastError };
}

export function validateExtractedAiPayload(raw) {
  if (!raw || typeof raw !== 'object') return null;

  const docType =
    typeof raw.documentType === 'string' && ALLOWED_DOC_TYPES.has(raw.documentType)
      ? raw.documentType
      : 'unknown';

  const cleanField = (v) => (typeof v === 'string' ? v.trim().slice(0, 200) : '');
  const inconsistencies = Array.isArray(raw.inconsistencies)
    ? raw.inconsistencies.filter((x) => typeof x === 'string').map((x) => x.trim().slice(0, 240))
    : [];

  return {
    documentType: docType,
    companyName: cleanField(raw.companyName),
    taxId: cleanField(raw.taxId).toUpperCase(),
    registrationNumber: cleanField(raw.registrationNumber).toUpperCase(),
    accountHolderName: cleanField(raw.accountHolderName),
    bankName: cleanField(raw.bankName),
    country: cleanField(raw.country).toUpperCase(),
    confidence:
      typeof raw.confidence === 'number' && raw.confidence >= 0 && raw.confidence <= 1
        ? Number(raw.confidence.toFixed(2))
        : 0.7,
    inconsistencies,
  };
}

/**
 * Extract structured fields from scrubbed document text using Gemini API.
 * Never receives raw bank account numbers.
 */
export async function extractDocumentFieldsWithAI(text, categoryHint, options = {}) {
  const safeText = scrubSensitiveNumbers(text || '').slice(0, 6000);
  if (!safeText.trim()) {
    return { ok: false, skipped: true, data: null, error: 'No text available for AI extraction.' };
  }

  const prompt = [
    'You are a vendor compliance document parser.',
    'Extract structured fields from the document text below and return ONLY valid JSON.',
    'Do NOT include or guess any bank account numbers.',
    'Allowed documentType values: "tax_certificate", "company_registration", "bank_proof", "compliance_other", "unknown".',
    `Uploaded category hint: ${categoryHint || 'unknown'}`,
    'Return JSON with exact keys:',
    '{ "documentType": string, "companyName": string, "taxId": string, "registrationNumber": string, "accountHolderName": string, "bankName": string, "country": string, "confidence": number, "inconsistencies": string[] }',
    'Document text:',
    safeText,
  ].join('\n');

  const response = await callGeminiJson(prompt, options);
  if (!response.ok) {
    return response;
  }

  const validated = validateExtractedAiPayload(response.data);
  if (!validated) {
    return {
      ok: false,
      skipped: false,
      data: null,
      error: 'AI returned invalid extraction schema.',
    };
  }

  return { ok: true, skipped: false, data: validated, error: '' };
}

export function buildDeterministicExplanation(decision) {
  const passed = (decision.checks || []).filter((c) => c.status === 'PASS').length;
  const total = (decision.checks || []).length;
  const base = `Deterministic compliance review completed (${passed}/${total} checks passed). Final decision: ${decision.status}. ${decision.reason}`;
  if (decision.recommendedAction) {
    return `${base} Recommended action: ${decision.recommendedAction}`;
  }
  return base;
}

/**
 * Generates an advisory explanation of deterministic validation results.
 * AI output NEVER overrides the deterministic status.
 */
export async function generateDecisionExplanationWithAI(decision, options = {}) {
  const safePromptPayload = {
    deterministicStatus: decision.status,
    deterministicReason: decision.reason,
    checks: decision.checks,
    missingInformation: decision.missingInformation,
    warnings: decision.warnings,
    failedChecks: decision.failedChecks,
    recommendedAction: decision.recommendedAction,
  };

  const prompt = [
    'You are an enterprise procurement compliance assistant.',
    'Summarize the deterministic vendor onboarding decision clearly in 2-3 concise sentences.',
    'IMPORTANT: You cannot change deterministicStatus. Treat it as final.',
    'Never mention or request full bank account numbers.',
    'Return ONLY JSON with key: { "explanation": string }',
    `Data: ${JSON.stringify(safePromptPayload)}`,
  ].join('\n');

  const response = await callGeminiJson(prompt, options);
  if (!response.ok || typeof response.data?.explanation !== 'string' || !response.data.explanation.trim()) {
    return {
      ok: false,
      explanation: buildDeterministicExplanation(decision),
      error: response.error,
    };
  }

  return {
    ok: true,
    explanation: response.data.explanation.trim().slice(0, 1000),
    error: '',
  };
}

export function buildDeterministicFollowUpDraft(application, decision) {
  const bullets = [];

  for (const missing of decision.missingInformation || []) {
    bullets.push(`- ${missing}.`);
  }
  for (const check of decision.checks || []) {
    if (check.status === 'REVIEW' && check.code !== 'REQUIRED_DOCUMENTS') {
      bullets.push(`- ${check.detail}`);
    }
  }
  if (bullets.length === 0 && decision.reason) {
    bullets.push(`- ${decision.reason}`);
  }

  const subject = 'Additional Information Required for Vendor Onboarding';
  const body = [
    'Dear Vendor,',
    '',
    `We have reviewed your onboarding submission (${application.applicationId} - ${application.companyName}).`,
    '',
    'The following information requires attention:',
    '',
    ...bullets,
    '',
    'Please submit the required information to continue the onboarding process.',
    '',
    'Regards,',
    'Procurement Team',
  ].join('\n');

  return { subject, body };
}

/**
 * Generates a vendor follow-up message from actual validation results.
 * Falls back cleanly to deterministic template if AI API is disabled or fails.
 */
export async function generateFollowUpDraftWithAI(application, decision, options = {}) {
  const fallback = buildDeterministicFollowUpDraft(application, decision);

  const safePayload = {
    applicationId: application.applicationId,
    companyName: application.companyName,
    contactPerson: application.contactPerson,
    reason: decision.reason,
    missingInformation: decision.missingInformation,
    reviewChecks: (decision.checks || []).filter((c) => c.status === 'REVIEW'),
  };

  const prompt = [
    'You are a procurement operations specialist.',
    'Draft a polite, clear vendor follow-up email based strictly on the validation issues below.',
    'Never ask for full bank account numbers.',
    'Return ONLY JSON with keys: { "subject": string, "body": string }',
    `Validation summary: ${JSON.stringify(safePayload)}`,
  ].join('\n');

  const response = await callGeminiJson(prompt, options);
  if (
    !response.ok ||
    typeof response.data?.subject !== 'string' ||
    typeof response.data?.body !== 'string' ||
    !response.data.body.trim()
  ) {
    return { ...fallback, source: 'deterministic', error: response.error };
  }

  return {
    subject: response.data.subject.trim().slice(0, 200),
    body: response.data.body.trim().slice(0, 3000),
    source: 'ai',
    error: '',
  };
}
