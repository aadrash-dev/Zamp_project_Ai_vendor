import fs from 'fs';
import path from 'path';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import app from '../app.js';
import { connectDatabase, disconnectDatabase } from '../config/db.js';
import { ensureDefaultBusinessRules } from '../config/defaultRules.js';
import User from '../models/User.js';
import Vendor from '../models/Vendor.js';
import VendorApplication from '../models/VendorApplication.js';
import VendorDocument from '../models/VendorDocument.js';
import WorkflowExecution from '../models/WorkflowExecution.js';
import AuditLog from '../models/AuditLog.js';
import { buildValidVendorPayload, createPdfBuffer } from './testFixtures.js';

let mongoServer;
let adminAgent;
let vendorAgent;
let taxPdfBuffer;
let regPdfBuffer;
let bankPdfBuffer;

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await connectDatabase(mongoServer.getUri());
  await ensureDefaultBusinessRules();

  taxPdfBuffer = await createPdfBuffer([
    'TAX REGISTRATION CERTIFICATE',
    'Company Legal Name: ABC Technologies Pvt Ltd',
    'Tax ID: DEMO-TAX-12345',
    'Country: IN',
  ]);
  regPdfBuffer = await createPdfBuffer([
    'CERTIFICATE OF INCORPORATION',
    'Company Legal Name: ABC Technologies Pvt Ltd',
    'Company Registration No: DEMO-REG-1001',
    'Country: IN',
  ]);
  bankPdfBuffer = await createPdfBuffer([
    'BANK VERIFICATION LETTER',
    'Account Holder Name: ABC Technologies Pvt Ltd',
    'Bank Name: HDFC Corporate Bank',
    'Account Number: 98765432101234',
  ]);
});

afterAll(async () => {
  await disconnectDatabase();
  if (mongoServer) await mongoServer.stop();
});

beforeEach(async () => {
  await Promise.all([
    User.deleteMany({}),
    Vendor.deleteMany({}),
    VendorApplication.deleteMany({}),
    VendorDocument.deleteMany({}),
    WorkflowExecution.deleteMany({}),
    AuditLog.deleteMany({}),
  ]);

  // Seed admin and vendor users
  const adminHash = await User.hashPassword('Admin@12345');
  const vendorHash = await User.hashPassword('Vendor@12345');

  await User.create([
    { name: 'Admin Reviewer', email: 'admin@test.demo', passwordHash: adminHash, role: 'admin' },
    { name: 'Vendor User', email: 'vendor@test.demo', passwordHash: vendorHash, role: 'vendor' },
  ]);

  adminAgent = request.agent(app);
  vendorAgent = request.agent(app);

  await adminAgent.post('/api/auth/login').send({
    email: 'admin@test.demo',
    password: 'Admin@12345',
  });
  await vendorAgent.post('/api/auth/login').send({
    email: 'vendor@test.demo',
    password: 'Vendor@12345',
  });
});

describe('Integration Tests — End-to-End Vendor Onboarding & Edge Cases', () => {
  it('blocks unauthenticated requests and prevents unauthorized vendor admin actions (401/403)', async () => {
    const unauth = await request(app).get('/api/vendors/applications');
    expect(unauth.status).toBe(401);

    const vendorDash = await vendorAgent.get('/api/dashboard/summary');
    expect(vendorDash.status).toBe(403);

    const submitRes = await vendorAgent.post('/api/vendors/applications').send(buildValidVendorPayload());
    expect(submitRes.status).toBe(201);

    const selfApprove = await vendorAgent
      .post(`/api/admin/applications/${submitRes.body.application._id}/approve`)
      .send({ reason: 'Trying to self approve' });
    expect(selfApprove.status).toBe(403);
  });

  it('rejects empty/invalid input, unsupported file types, oversized files, and concurrent duplicate submissions', async () => {
    const emptyRes = await vendorAgent.post('/api/vendors/applications').send({});
    expect(emptyRes.status).toBe(400);

    const key = 'concurrent-key-12345';
    const [res1, res2] = await Promise.all([
      vendorAgent
        .post('/api/vendors/applications')
        .send(buildValidVendorPayload({ idempotencyKey: key })),
      vendorAgent
        .post('/api/vendors/applications')
        .send(buildValidVendorPayload({ idempotencyKey: key })),
    ]);
    const codes = [res1.status, res2.status].sort();
    expect(codes).toEqual([200, 201]);

    const appId = res1.body.application._id;

    // Unsupported file type (.txt)
    const badFileRes = await vendorAgent
      .post(`/api/vendors/applications/${appId}/documents`)
      .attach('documents', Buffer.from('plain text'), 'notes.txt');
    expect(badFileRes.status).toBe(400);

    // Oversized file (>5 MB)
    const bigBuf = Buffer.alloc(6 * 1024 * 1024, 0x25);
    const bigFileRes = await vendorAgent
      .post(`/api/vendors/applications/${appId}/documents`)
      .attach('documents', bigBuf, 'huge.pdf');
    expect(bigFileRes.status).toBe(413);
  });

  it('Fixture 1 (Valid Vendor): approves application, masks bank info, creates active Vendor, and streams SSE', async () => {
    const subRes = await vendorAgent.post('/api/vendors/applications').send(buildValidVendorPayload());
    expect(subRes.status).toBe(201);
    const appDoc = subRes.body.application;

    // Sensitive masking check
    expect(appDoc.bankDetails.accountNumberMasked).toBe('**********1234');
    expect(JSON.stringify(appDoc)).not.toContain('98765432101234');

    const upRes = await vendorAgent
      .post(`/api/vendors/applications/${appDoc._id}/documents`)
      .field('categories', JSON.stringify(['tax_certificate', 'company_registration', 'bank_proof']))
      .attach('documents', taxPdfBuffer, 'tax_cert.pdf')
      .attach('documents', regPdfBuffer, 'reg_cert.pdf')
      .attach('documents', bankPdfBuffer, 'bank_proof.pdf');
    expect(upRes.status).toBe(201);
    expect(upRes.body.documents).toHaveLength(3);

    const reviewRes = await adminAgent.post(`/api/vendors/applications/${appDoc._id}/review`);
    expect(reviewRes.status).toBe(200);
    expect(reviewRes.body.application.status).toBe('APPROVED');
    expect(reviewRes.body.execution.stages).toHaveLength(9);
    expect(reviewRes.body.execution.status).toBe('COMPLETED');

    const activeVendor = await Vendor.findOne({ taxRegistrationNumber: 'DEMO-TAX-12345' });
    expect(activeVendor).toBeTruthy();
    expect(activeVendor.status).toBe('ACTIVE');

    // SSE endpoint verification
    const sseRes = await adminAgent.get(`/api/workflows/${reviewRes.body.executionId}/events`);
    expect(sseRes.status).toBe(200);
    expect(sseRes.headers['content-type']).toContain('text/event-stream');
    expect(sseRes.text).toContain('event: snapshot');
    expect(sseRes.text).toContain('event: workflow_completed');

    // Cleanup uploaded files
    for (const d of upRes.body.documents) {
      const stored = await VendorDocument.findById(d._id);
      if (stored?.filePath && fs.existsSync(stored.filePath)) fs.unlinkSync(stored.filePath);
    }
  });

  it('Edge Case 1 (Missing Tax Document): assigns PENDING, identifies missing document, and generates follow-up message', async () => {
    const subRes = await vendorAgent.post('/api/vendors/applications').send(buildValidVendorPayload());
    const appDoc = subRes.body.application;

    await vendorAgent
      .post(`/api/vendors/applications/${appDoc._id}/documents`)
      .field('categories', JSON.stringify(['company_registration', 'bank_proof']))
      .attach('documents', regPdfBuffer, 'reg_cert.pdf')
      .attach('documents', bankPdfBuffer, 'bank_proof.pdf');

    const reviewRes = await adminAgent.post(`/api/vendors/applications/${appDoc._id}/review`);
    expect(reviewRes.status).toBe(200);
    expect(reviewRes.body.application.status).toBe('PENDING');
    expect(reviewRes.body.application.decision.missingInformation.join(' ')).toContain(
      'Tax registration certificate'
    );
    expect(reviewRes.body.application.followUpMessage.subject).toContain('Additional Information');
    expect(reviewRes.body.application.followUpMessage.body).toContain('Tax registration certificate');
  });

  it('Edge Case 2 (Bank Account Holder Mismatch): assigns PENDING with manualReviewRequired and allows admin approval with reason', async () => {
    const subRes = await vendorAgent.post('/api/vendors/applications').send(
      buildValidVendorPayload({
        bankDetails: {
          accountHolderName: 'Rajesh Kumar Personal Account',
          bankName: 'HDFC Corporate Bank',
          accountNumber: '98765432101234',
          ifscOrSwift: 'HDFC0001234',
        },
      })
    );
    const appDoc = subRes.body.application;

    await vendorAgent
      .post(`/api/vendors/applications/${appDoc._id}/documents`)
      .field('categories', JSON.stringify(['tax_certificate', 'company_registration', 'bank_proof']))
      .attach('documents', taxPdfBuffer, 'tax_cert.pdf')
      .attach('documents', regPdfBuffer, 'reg_cert.pdf')
      .attach('documents', bankPdfBuffer, 'bank_proof.pdf');

    const reviewRes = await adminAgent.post(`/api/vendors/applications/${appDoc._id}/review`);
    expect(reviewRes.status).toBe(200);
    expect(reviewRes.body.application.status).toBe('PENDING');
    expect(reviewRes.body.application.manualReviewRequired).toBe(true);

    const bankCheck = reviewRes.body.application.decision.checks.find(
      (c) => c.code === 'BANK_HOLDER_CONSISTENCY'
    );
    expect(bankCheck.status).toBe('REVIEW');

    // Admin approval requires reason
    const noReason = await adminAgent
      .post(`/api/admin/applications/${appDoc._id}/approve`)
      .send({ reason: '' });
    expect(noReason.status).toBe(400);

    const approved = await adminAgent
      .post(`/api/admin/applications/${appDoc._id}/approve`)
      .send({ reason: 'Verified corporate resolution authorizing founder account.' });
    expect(approved.status).toBe(200);
    expect(approved.body.application.status).toBe('APPROVED');
  });

  it('Edge Case 3 (Duplicate Vendor): detects existing vendor, rejects duplicate, and blocks duplicate approval', async () => {
    // First create approved vendor
    const firstSub = await vendorAgent.post('/api/vendors/applications').send(buildValidVendorPayload());
    const firstApp = firstSub.body.application;
    await vendorAgent
      .post(`/api/vendors/applications/${firstApp._id}/documents`)
      .field('categories', JSON.stringify(['tax_certificate', 'company_registration', 'bank_proof']))
      .attach('documents', taxPdfBuffer, 'tax_cert.pdf')
      .attach('documents', regPdfBuffer, 'reg_cert.pdf')
      .attach('documents', bankPdfBuffer, 'bank_proof.pdf');
    await adminAgent.post(`/api/vendors/applications/${firstApp._id}/review`);

    // Submit duplicate vendor from another vendor account (same tax ID & normalized name variant)
    const vendor2Hash = await User.hashPassword('Vendor2@12345');
    await User.create({
      name: 'Second Vendor User',
      email: 'vendor2@test.demo',
      passwordHash: vendor2Hash,
      role: 'vendor',
    });
    const vendor2Agent = request.agent(app);
    await vendor2Agent.post('/api/auth/login').send({
      email: 'vendor2@test.demo',
      password: 'Vendor2@12345',
    });

    const dupSub = await vendor2Agent.post('/api/vendors/applications').send(
      buildValidVendorPayload({
        companyName: 'ABC Technologies Private Limited',
        companyEmail: 'new@abctech.demo',
      })
    );
    expect(dupSub.status).toBe(201);
    const dupApp = dupSub.body.application;

    const dupReview = await adminAgent.post(`/api/vendors/applications/${dupApp._id}/review`);
    expect(dupReview.status).toBe(200);
    expect(dupReview.body.application.status).toBe('REJECTED');
    expect(dupReview.body.application.duplicateMatch.isDuplicate).toBe(true);
    expect(dupReview.body.application.duplicateMatch.matchedReferenceCode).toMatch(/^VND-/);

    // Admin cannot approve a confirmed duplicate
    const blockedApprove = await adminAgent
      .post(`/api/admin/applications/${dupApp._id}/approve`)
      .send({ reason: 'Force approve duplicate' });
    expect(blockedApprove.status).toBe(409);
  });

  it('Edge Case 4 (Corrupted Document): flags MANUAL_REVIEW without crashing and keeps application PENDING', async () => {
    const subRes = await vendorAgent.post('/api/vendors/applications').send(buildValidVendorPayload());
    const appDoc = subRes.body.application;

    const upRes = await vendorAgent
      .post(`/api/vendors/applications/${appDoc._id}/documents`)
      .field('categories', JSON.stringify(['tax_certificate', 'company_registration', 'bank_proof']))
      .attach('documents', Buffer.from('CORRUPT_BYTES_XYZ'), 'corrupt_tax.pdf')
      .attach('documents', regPdfBuffer, 'reg_cert.pdf')
      .attach('documents', bankPdfBuffer, 'bank_proof.pdf');
    expect(upRes.status).toBe(201);

    const reviewRes = await adminAgent.post(`/api/vendors/applications/${appDoc._id}/review`);
    expect(reviewRes.status).toBe(200);
    expect(reviewRes.body.execution.status).toBe('COMPLETED');
    expect(reviewRes.body.application.status).toBe('PENDING');
    expect(reviewRes.body.application.manualReviewRequired).toBe(true);
    expect(reviewRes.body.application.followUpMessage.body).toContain('corrupt_tax.pdf');
  });
});
