import fs from 'fs';
import os from 'os';
import path from 'path';
import { describe, expect, it } from 'vitest';
import { normalizeCompanyName, compareEntityNames } from '../utils/normalize.js';
import { maskAccountNumber, scrubSensitiveNumbers } from '../utils/masking.js';
import { DEFAULT_COUNTRY_RULES } from '../config/defaultRules.js';
import {
  checkRequiredFields,
  evaluateVendorApplication,
  validateTaxIdFormat,
} from '../services/vendorValidationService.js';
import { processUploadedDocument } from '../services/documentProcessorService.js';
import { callGeminiJson, generateDecisionExplanationWithAI } from '../services/aiService.js';
import { createPdfBuffer } from './testFixtures.js';

describe('Unit Tests — Normalization, Masking, Validation & Error Handling', () => {
  it('normalizes company names and compares entity variants accurately', () => {
    expect(normalizeCompanyName('  ABC Technologies, Pvt. Ltd.  ')).toBe('abc technologies');
    expect(normalizeCompanyName('Apex Global Inc.')).toBe('apex global');
    const match = compareEntityNames('ABC Technologies Pvt Ltd', 'ABC Technologies Private Limited');
    expect(match.matched).toBe(true);
    expect(match.exactNormalizedMatch).toBe(true);
  });

  it('masks bank account numbers and scrubs sensitive digits from AI text', () => {
    expect(maskAccountNumber('98765432101234')).toBe('**********1234');
    const scrubbed = scrubSensitiveNumbers('Account Number: 98765432101234 Holder: ABC Tech');
    expect(scrubbed).not.toContain('98765432101234');
    expect(scrubbed).toContain('1234');
  });

  it('validates required vendor fields', () => {
    const res = checkRequiredFields({
      companyName: 'Test Co',
      bankDetails: {},
    });
    expect(res.passed).toBe(false);
    expect(res.check.status).toBe('REVIEW');
    expect(res.missing.length).toBeGreaterThan(3);
  });

  it('validates country-specific configurable tax ID formats', () => {
    const inRule = DEFAULT_COUNTRY_RULES.find((r) => r.countryCode === 'IN');
    const usRule = DEFAULT_COUNTRY_RULES.find((r) => r.countryCode === 'US');

    expect(validateTaxIdFormat('29ABCDE1234F1Z5', inRule).status).toBe('PASS');
    expect(validateTaxIdFormat('DEMO-TAX-12345', inRule).status).toBe('PASS');
    expect(validateTaxIdFormat('BAD-TAX', inRule).status).toBe('FAIL');

    expect(validateTaxIdFormat('12-3456789', usRule).status).toBe('PASS');
    expect(validateTaxIdFormat('9999', usRule).status).toBe('FAIL');
  });

  it('evaluates deterministic decision outcomes correctly', async () => {
    const inRule = DEFAULT_COUNTRY_RULES.find((r) => r.countryCode === 'IN');
    const baseApp = {
      companyName: 'ABC Technologies Pvt Ltd',
      companyEmail: 'ops@abctech.demo',
      contactPerson: 'Ananya Verma',
      phoneNumber: '+91 9876543210',
      country: 'IN',
      companyRegistrationNumber: 'DEMO-REG-1001',
      taxRegistrationNumber: 'DEMO-TAX-12345',
      bankDetails: {
        accountHolderName: 'ABC Technologies Pvt Ltd',
        bankName: 'HDFC Bank',
        accountNumberMasked: '**********1234',
        accountNumberLast4: '1234',
        ifscOrSwift: 'HDFC0001234',
      },
    };

    const validDocs = [
      {
        category: 'tax_certificate',
        originalName: 'tax.pdf',
        extractionStatus: 'COMPLETED',
        extractedData: { companyName: 'ABC Technologies Pvt Ltd', taxId: 'DEMO-TAX-12345' },
      },
      {
        category: 'company_registration',
        originalName: 'reg.pdf',
        extractionStatus: 'COMPLETED',
        extractedData: { companyName: 'ABC Technologies Pvt Ltd', registrationNumber: 'DEMO-REG-1001' },
      },
      {
        category: 'bank_proof',
        originalName: 'bank.pdf',
        extractionStatus: 'COMPLETED',
        extractedData: { companyName: 'ABC Technologies Pvt Ltd', accountHolderName: 'ABC Technologies Pvt Ltd' },
      },
    ];

    const approved = await evaluateVendorApplication(baseApp, validDocs, {
      countryRule: inRule,
      duplicateResult: { isDuplicate: false, matchReasons: [], check: { code: 'DUPLICATE_DETECTION', name: 'Duplicate vendor check', status: 'PASS', detail: 'No duplicate found.' } },
    });
    expect(approved.decision.status).toBe('APPROVED');

    // Missing tax certificate -> PENDING
    const pendingMissingDoc = await evaluateVendorApplication(baseApp, validDocs.slice(1), {
      countryRule: inRule,
      duplicateResult: { isDuplicate: false, matchReasons: [], check: { code: 'DUPLICATE_DETECTION', name: 'Duplicate vendor check', status: 'PASS', detail: 'No duplicate found.' } },
    });
    expect(pendingMissingDoc.decision.status).toBe('PENDING');
    expect(pendingMissingDoc.decision.missingInformation.some((m) => m.includes('Tax registration'))).toBe(true);

    // Bank mismatch -> PENDING
    const bankMismatchApp = {
      ...baseApp,
      bankDetails: { ...baseApp.bankDetails, accountHolderName: 'John Doe Personal' },
    };
    const pendingMismatch = await evaluateVendorApplication(bankMismatchApp, validDocs, {
      countryRule: inRule,
      duplicateResult: { isDuplicate: false, matchReasons: [], check: { code: 'DUPLICATE_DETECTION', name: 'Duplicate vendor check', status: 'PASS', detail: 'No duplicate found.' } },
    });
    expect(pendingMismatch.decision.status).toBe('PENDING');
    expect(pendingMismatch.decision.manualReviewRequired).toBe(true);

    // Invalid tax ID -> REJECTED
    const invalidTaxApp = { ...baseApp, taxRegistrationNumber: 'INVALID-99' };
    const rejectedTax = await evaluateVendorApplication(invalidTaxApp, validDocs, {
      countryRule: inRule,
      duplicateResult: { isDuplicate: false, matchReasons: [], check: { code: 'DUPLICATE_DETECTION', name: 'Duplicate vendor check', status: 'PASS', detail: 'No duplicate found.' } },
    });
    expect(rejectedTax.decision.status).toBe('REJECTED');
  });

  it('handles corrupted PDFs gracefully without crashing and parses valid PDFs', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vfa-doc-test-'));
    const corruptPath = path.join(tmpDir, 'corrupt.pdf');
    fs.writeFileSync(corruptPath, 'NOT_A_REAL_PDF_FILE');

    const corruptResult = await processUploadedDocument({
      category: 'tax_certificate',
      originalName: 'corrupt.pdf',
      mimeType: 'application/pdf',
      filePath: corruptPath,
    });
    expect(corruptResult.extractionStatus).toBe('MANUAL_REVIEW');
    expect(corruptResult.extractionError).toContain('Corrupted');

    const validPdfBuf = await createPdfBuffer([
      'TAX REGISTRATION CERTIFICATE',
      'Company Legal Name: ABC Technologies Pvt Ltd',
      'Tax ID: DEMO-TAX-12345',
      'Country: IN',
    ]);
    const validPath = path.join(tmpDir, 'tax.pdf');
    fs.writeFileSync(validPath, validPdfBuf);

    const validResult = await processUploadedDocument({
      category: 'tax_certificate',
      originalName: 'tax.pdf',
      mimeType: 'application/pdf',
      filePath: validPath,
    });
    expect(validResult.extractionStatus).toBe('COMPLETED');
    expect(validResult.extractedData.taxId).toBe('DEMO-TAX-12345');
    expect(validResult.extractedData.companyName).toContain('ABC Technologies');

    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('retries AI API on timeout/failure and falls back cleanly to deterministic explanation', async () => {
    let calls = 0;
    const failingFetch = async () => {
      calls += 1;
      const err = new Error('Simulated timeout');
      err.name = 'AbortError';
      throw err;
    };

    const res = await callGeminiJson('test prompt', {
      apiKey: 'fake-key-for-test',
      maxRetries: 2,
      timeoutMs: 50,
      fetchFn: failingFetch,
    });
    expect(res.ok).toBe(false);
    expect(calls).toBe(3); // initial + 2 retries
    expect(res.error).toContain('timed out');

    const explain = await generateDecisionExplanationWithAI(
      {
        status: 'PENDING',
        reason: 'Bank account holder name does not match.',
        checks: [{ status: 'PASS' }, { status: 'REVIEW' }],
        recommendedAction: 'Verify bank ownership manually.',
      },
      { apiKey: 'fake-key-for-test', maxRetries: 0, fetchFn: failingFetch }
    );
    expect(explain.ok).toBe(false);
    expect(explain.explanation).toContain('PENDING');
  });
});
