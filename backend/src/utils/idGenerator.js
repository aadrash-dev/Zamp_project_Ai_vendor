import crypto from 'crypto';

export function generateApplicationId() {
  const year = new Date().getFullYear();
  const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `VFA-${year}-${suffix}`;
}

export function generateVendorCode() {
  const year = new Date().getFullYear();
  const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `VND-${year}-${suffix}`;
}

export function generateExecutionId() {
  const stamp = Date.now().toString(36).toUpperCase();
  const rand = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `EXE-${stamp}-${rand}`;
}
