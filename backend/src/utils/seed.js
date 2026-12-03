import fs from 'fs';
import path from 'path';
import env from '../config/env.js';
import { connectDatabase, disconnectDatabase } from '../config/db.js';
import { ensureDefaultBusinessRules } from '../config/defaultRules.js';
import User from '../models/User.js';
import Vendor from '../models/Vendor.js';
import VendorApplication from '../models/VendorApplication.js';
import VendorDocument from '../models/VendorDocument.js';
import WorkflowExecution from '../models/WorkflowExecution.js';
import AuditLog from '../models/AuditLog.js';
import { generateApplicationId } from './idGenerator.js';
import { getLast4, hashSensitiveValue, maskAccountNumber } from './masking.js';
import { normalizeCompanyName } from './normalize.js';
import { recordAuditLog } from './auditLogger.js';
import {
  createWorkflowExecutionRecord,
  executeOnboardingWorkflow,
} from '../services/workflowEngineService.js';
import { createPdfBuffer } from '../tests/testFixtures.js';

async function attachPdfDocument({ application, category, filename, lines, actor }) {
  if (!fs.existsSync(env.uploadDir)) {
    fs.mkdirSync(env.uploadDir, { recursive: true });
  }
  const buffer = await createPdfBuffer(lines);
  const storedName = `seed-${Date.now()}-${Math.random().toString(36).slice(2, 7)}-${filename}`;
  const filePath = path.join(env.uploadDir, storedName);
  fs.writeFileSync(filePath, buffer);

  const doc = await VendorDocument.create({
    application: application._id,
    applicationCode: application.applicationId,
    category,
    originalName: filename,
    storedName,
    mimeType: 'application/pdf',
    sizeBytes: buffer.length,
    filePath,
    extractionStatus: 'PENDING',
  });

  await recordAuditLog({
    application: application._id,
    applicationCode: application.applicationId,
    actor,
    action: 'DOCUMENT_UPLOADED',
    reason: `Uploaded ${category} (${filename})`,
  });

  return doc;
}

async function createAndRunApplication({ user, payload, docs = [] }) {
  const applicationId = generateApplicationId();
  const application = await VendorApplication.create({
    applicationId,
    submittedBy: user._id,
    companyName: payload.companyName,
    normalizedCompanyName: normalizeCompanyName(payload.companyName),
    companyEmail: payload.companyEmail,
    contactPerson: payload.contactPerson,
    phoneNumber: payload.phoneNumber,
    country: payload.country,
    companyRegistrationNumber: payload.companyRegistrationNumber,
    taxRegistrationNumber: payload.taxRegistrationNumber,
    bankDetails: {
      accountHolderName: payload.bankDetails.accountHolderName,
      bankName: payload.bankDetails.bankName,
      accountNumberMasked: maskAccountNumber(payload.bankDetails.accountNumber),
      accountNumberLast4: getLast4(payload.bankDetails.accountNumber),
      accountNumberHash: hashSensitiveValue(payload.bankDetails.accountNumber),
      ifscOrSwift: payload.bankDetails.ifscOrSwift || '',
    },
    status: 'SUBMITTED',
  });

  await recordAuditLog({
    application: application._id,
    applicationCode: application.applicationId,
    actor: user,
    action: 'VENDOR_SUBMITTED',
    newStatus: 'SUBMITTED',
    reason: `Vendor application submitted for ${application.companyName}`,
  });

  for (const d of docs) {
    await attachPdfDocument({
      application,
      category: d.category,
      filename: d.filename,
      lines: d.lines,
      actor: user,
    });
  }

  const execution = await createWorkflowExecutionRecord({ application, actor: user });
  const result = await executeOnboardingWorkflow({
    executionId: execution.executionId,
    actor: user,
  });

  return result.application;
}

export async function seedDemoData() {
  await ensureDefaultBusinessRules();

  // Clear existing demo collections for a clean, deterministic seed
  await Promise.all([
    User.deleteMany({}),
    Vendor.deleteMany({}),
    VendorApplication.deleteMany({}),
    VendorDocument.deleteMany({}),
    WorkflowExecution.deleteMany({}),
    AuditLog.deleteMany({}),
  ]);

  const [adminHash, vendorHash] = await Promise.all([
    User.hashPassword('Admin@12345'),
    User.hashPassword('Vendor@12345'),
  ]);

  const [adminUser, vendor1, vendor2] = await User.create([
    {
      name: 'Procurement Admin',
      email: 'admin@vendorflow.ai',
      passwordHash: adminHash,
      role: 'admin',
    },
    {
      name: 'Ananya Verma (ABC Tech)',
      email: 'vendor@abctech.demo',
      passwordHash: vendorHash,
      role: 'vendor',
    },
    {
      name: 'Liam Carter (Global Ops)',
      email: 'vendor2@globalops.demo',
      passwordHash: vendorHash,
      role: 'vendor',
    },
  ]);

  // 1. Approved vendor
  const app1 = await createAndRunApplication({
    user: vendor1,
    payload: {
      companyName: 'ABC Technologies Pvt Ltd',
      companyEmail: 'compliance@abctech.demo',
      contactPerson: 'Ananya Verma',
      phoneNumber: '+91 9876543210',
      country: 'IN',
      companyRegistrationNumber: 'DEMO-REG-1001',
      taxRegistrationNumber: 'DEMO-TAX-12345',
      bankDetails: {
        accountHolderName: 'ABC Technologies Pvt Ltd',
        bankName: 'HDFC Corporate Bank',
        accountNumber: '98765432101234',
        ifscOrSwift: 'HDFC0001234',
      },
    },
    docs: [
      {
        category: 'tax_certificate',
        filename: 'abc_tax_certificate.pdf',
        lines: [
          'TAX REGISTRATION CERTIFICATE',
          'Company Legal Name: ABC Technologies Pvt Ltd',
          'Tax ID: DEMO-TAX-12345',
          'Country: IN',
        ],
      },
      {
        category: 'company_registration',
        filename: 'abc_incorporation.pdf',
        lines: [
          'CERTIFICATE OF INCORPORATION',
          'Company Legal Name: ABC Technologies Pvt Ltd',
          'Company Registration No: DEMO-REG-1001',
          'Country: IN',
        ],
      },
      {
        category: 'bank_proof',
        filename: 'abc_bank_letter.pdf',
        lines: [
          'BANK VERIFICATION LETTER',
          'Account Holder Name: ABC Technologies Pvt Ltd',
          'Bank Name: HDFC Corporate Bank',
        ],
      },
    ],
  });

  // 2. Pending vendor due to missing tax document
  const app2 = await createAndRunApplication({
    user: vendor2,
    payload: {
      companyName: 'Northstar Cloud Systems LLC',
      companyEmail: 'finance@northstarcloud.demo',
      contactPerson: 'Liam Carter',
      phoneNumber: '+1 415 555 0192',
      country: 'US',
      companyRegistrationNumber: 'US-DE-8829104',
      taxRegistrationNumber: '12-3456789',
      bankDetails: {
        accountHolderName: 'Northstar Cloud Systems LLC',
        bankName: 'Silicon Valley Commercial Bank',
        accountNumber: '445566778899',
        ifscOrSwift: '121000358',
      },
    },
    docs: [
      {
        category: 'company_registration',
        filename: 'northstar_articles.pdf',
        lines: [
          'CERTIFICATE OF INCORPORATION',
          'Company Legal Name: Northstar Cloud Systems LLC',
          'Company Registration No: US-DE-8829104',
          'Country: US',
        ],
      },
      {
        category: 'bank_proof',
        filename: 'northstar_bank_proof.pdf',
        lines: [
          'BANK STATEMENT',
          'Account Holder Name: Northstar Cloud Systems LLC',
          'Bank Name: Silicon Valley Commercial Bank',
        ],
      },
    ],
  });

  // 3. Pending vendor due to bank account holder mismatch
  const app3 = await createAndRunApplication({
    user: vendor2,
    payload: {
      companyName: 'Apex Logistics UK Ltd',
      companyEmail: 'accounts@apexlogistics.demo',
      contactPerson: 'Oliver Bennett',
      phoneNumber: '+44 20 7946 0921',
      country: 'GB',
      companyRegistrationNumber: '12345678',
      taxRegistrationNumber: 'GB123456789',
      bankDetails: {
        accountHolderName: 'John Miller Personal',
        bankName: 'Barclays Business UK',
        accountNumber: '887766554433',
        ifscOrSwift: '200000',
      },
    },
    docs: [
      {
        category: 'tax_certificate',
        filename: 'apex_vat_cert.pdf',
        lines: [
          'VAT CERTIFICATE',
          'Company Legal Name: Apex Logistics UK Ltd',
          'Tax ID: GB123456789',
          'Country: GB',
        ],
      },
      {
        category: 'company_registration',
        filename: 'apex_companies_house.pdf',
        lines: [
          'COMPANIES HOUSE CERTIFICATE OF INCORPORATION',
          'Company Legal Name: Apex Logistics UK Ltd',
          'Company Registration No: 12345678',
          'Country: GB',
        ],
      },
      {
        category: 'bank_proof',
        filename: 'apex_bank_proof.pdf',
        lines: [
          'BANK VERIFICATION LETTER',
          'Account Holder Name: John Miller Personal',
          'Bank Name: Barclays Business UK',
        ],
      },
    ],
  });

  // 4. Rejected vendor due to invalid tax ID
  const app4 = await createAndRunApplication({
    user: vendor2,
    payload: {
      companyName: 'Zephyr Traders Pte Ltd',
      companyEmail: 'billing@zephyrtraders.demo',
      contactPerson: 'Mei Lin Tan',
      phoneNumber: '+65 6789 0123',
      country: 'SG',
      companyRegistrationNumber: '202012345A',
      taxRegistrationNumber: 'INVALID-SG-99',
      bankDetails: {
        accountHolderName: 'Zephyr Traders Pte Ltd',
        bankName: 'DBS Corporate Singapore',
        accountNumber: '112233445566',
        ifscOrSwift: 'DBSSSGSG',
      },
    },
    docs: [
      {
        category: 'tax_certificate',
        filename: 'zephyr_tax.pdf',
        lines: [
          'TAX CERTIFICATE',
          'Company Legal Name: Zephyr Traders Pte Ltd',
          'Tax ID: INVALID-SG-99',
          'Country: SG',
        ],
      },
      {
        category: 'company_registration',
        filename: 'zephyr_acra.pdf',
        lines: [
          'CERTIFICATE OF INCORPORATION',
          'Company Legal Name: Zephyr Traders Pte Ltd',
          'Company Registration No: 202012345A',
          'Country: SG',
        ],
      },
      {
        category: 'bank_proof',
        filename: 'zephyr_bank.pdf',
        lines: [
          'BANK PROOF',
          'Account Holder Name: Zephyr Traders Pte Ltd',
          'Bank Name: DBS Corporate Singapore',
        ],
      },
    ],
  });

  // 5. Duplicate vendor application (matches app1 ABC Technologies)
  const app5 = await createAndRunApplication({
    user: vendor2,
    payload: {
      companyName: 'ABC Technologies Private Limited',
      companyEmail: 'duplicate-ops@abctech.demo',
      contactPerson: 'Rohan Mehta',
      phoneNumber: '+91 9988776655',
      country: 'IN',
      companyRegistrationNumber: 'DEMO-REG-1001',
      taxRegistrationNumber: 'DEMO-TAX-12345',
      bankDetails: {
        accountHolderName: 'ABC Technologies Private Limited',
        bankName: 'ICICI Corporate Bank',
        accountNumber: '554433221100',
        ifscOrSwift: 'ICIC0000123',
      },
    },
    docs: [
      {
        category: 'tax_certificate',
        filename: 'abc_dup_tax.pdf',
        lines: [
          'TAX REGISTRATION CERTIFICATE',
          'Company Legal Name: ABC Technologies Private Limited',
          'Tax ID: DEMO-TAX-12345',
          'Country: IN',
        ],
      },
    ],
  });

  console.log('[Seed] Seeded demo users and 5 realistic vendor onboarding applications:');
  for (const a of [app1, app2, app3, app4, app5]) {
    console.log(`  - ${a.applicationId} | ${a.companyName} | ${a.status}`);
  }
  console.log('[Seed] Admin login: admin@vendorflow.ai / Admin@12345');
  console.log('[Seed] Vendor login: vendor@abctech.demo / Vendor@12345');
  console.log(`[Seed] Triggered by admin id: ${adminUser._id}`);
}

// Run standalone when executed directly via `node src/utils/seed.js`
const isDirectRun = process.argv[1] && process.argv[1].endsWith('seed.js');
if (isDirectRun) {
  connectDatabase()
    .then(() => seedDemoData())
    .then(() => disconnectDatabase())
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('[Seed] Error:', err);
      process.exit(1);
    });
}
