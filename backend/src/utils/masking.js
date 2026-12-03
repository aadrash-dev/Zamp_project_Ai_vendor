import crypto from 'crypto';

/**
 * Mask a sensitive account number so only the last 4 digits are visible.
 * Never returns or logs the full bank account number.
 */
export function maskAccountNumber(accountNumber = '') {
  const cleaned = String(accountNumber).replace(/\s+/g, '');
  if (!cleaned) return '****';
  if (cleaned.length <= 4) {
    return '*'.repeat(cleaned.length);
  }
  const last4 = cleaned.slice(-4);
  return `${'*'.repeat(Math.max(4, cleaned.length - 4))}${last4}`;
}

export function getLast4(accountNumber = '') {
  const cleaned = String(accountNumber).replace(/\s+/g, '');
  return cleaned.slice(-4);
}

export function hashSensitiveValue(value = '') {
  return crypto.createHash('sha256').update(String(value).trim()).digest('hex');
}

/**
 * Scrubs potential bank account numbers (8-18 consecutive digits) from text
 * before sending extracted text to external LLM prompts or storing previews.
 */
export function scrubSensitiveNumbers(text = '') {
  return String(text).replace(/\b\d{8,18}\b/g, (match) => {
    return `${'*'.repeat(match.length - 4)}${match.slice(-4)}`;
  });
}
