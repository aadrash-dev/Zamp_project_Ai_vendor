import { AppError } from '../middleware/errorMiddleware.js';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function sanitizeString(value, maxLen = 250) {
  if (typeof value !== 'string') return '';
  return value.replace(/[<>]/g, '').trim().slice(0, maxLen);
}

export function validateRegisterInput(body = {}) {
  const name = sanitizeString(body.name, 120);
  const email = sanitizeString(body.email, 160).toLowerCase();
  const password = typeof body.password === 'string' ? body.password : '';
  // Public registration can only create 'vendor' accounts (never self-escalate to admin)
  const role = 'vendor';

  const errors = [];
  if (!name || name.length < 2) errors.push('Name must be at least 2 characters.');
  if (!EMAIL_REGEX.test(email)) errors.push('Valid email address is required.');
  if (password.length < 6) errors.push('Password must be at least 6 characters.');

  if (errors.length) {
    throw new AppError('Invalid registration details', 400, errors);
  }

  return { name, email, password, role };
}

export function validateLoginInput(body = {}) {
  const email = sanitizeString(body.email, 160).toLowerCase();
  const password = typeof body.password === 'string' ? body.password : '';

  if (!EMAIL_REGEX.test(email) || !password) {
    throw new AppError('Valid email and password are required', 400);
  }

  return { email, password };
}

export function validateApplicationInput(body = {}) {
  const companyName = sanitizeString(body.companyName, 200);
  const companyEmail = sanitizeString(body.companyEmail, 160).toLowerCase();
  const contactPerson = sanitizeString(body.contactPerson, 150);
  const phoneNumber = sanitizeString(body.phoneNumber, 40);
  const country = sanitizeString(body.country, 10).toUpperCase();
  const companyRegistrationNumber = sanitizeString(body.companyRegistrationNumber, 60).toUpperCase();
  const taxRegistrationNumber = sanitizeString(body.taxRegistrationNumber, 60).toUpperCase();

  const bankRaw = body.bankDetails || body;
  const accountHolderName = sanitizeString(bankRaw.accountHolderName, 200);
  const bankName = sanitizeString(bankRaw.bankName, 160);
  const accountNumber = String(bankRaw.accountNumber || '').replace(/\s+/g, '');
  const ifscOrSwift = sanitizeString(bankRaw.ifscOrSwift, 30).toUpperCase();
  const idempotencyKey = sanitizeString(body.idempotencyKey, 120);

  const errors = [];
  if (!companyName) errors.push('Company legal name is required.');
  if (!EMAIL_REGEX.test(companyEmail)) errors.push('Valid company business email is required.');
  if (!contactPerson) errors.push('Contact person is required.');
  if (!phoneNumber || phoneNumber.length < 7) errors.push('Valid phone number is required.');
  if (!country || country.length < 2) errors.push('Country code is required.');
  if (!companyRegistrationNumber) errors.push('Company registration number is required.');
  if (!taxRegistrationNumber) errors.push('Tax registration number is required.');
  if (!accountHolderName) errors.push('Bank account holder name is required.');
  if (!bankName) errors.push('Bank name is required.');
  if (!/^[A-Za-z0-9]{6,24}$/.test(accountNumber)) {
    errors.push('Bank account number must be 6-24 alphanumeric characters.');
  }

  if (errors.length) {
    throw new AppError('Vendor application validation failed', 400, errors);
  }

  return {
    companyName,
    companyEmail,
    contactPerson,
    phoneNumber,
    country,
    companyRegistrationNumber,
    taxRegistrationNumber,
    accountHolderName,
    bankName,
    accountNumber,
    ifscOrSwift,
    idempotencyKey,
  };
}

export function validateAdminDecisionInput(body = {}) {
  const reason = sanitizeString(body.reason, 1000);
  if (!reason || reason.length < 5) {
    throw new AppError('A decision reason of at least 5 characters is required.', 400);
  }
  return { reason };
}
