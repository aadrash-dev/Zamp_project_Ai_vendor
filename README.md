# VendorFlow AI — Intelligent Vendor Onboarding System (PS-2)

**VendorFlow AI** is an end-to-end MERN + AI workflow application that automates enterprise vendor onboarding from initial registration and document upload through validation, duplicate detection, live workflow execution, and human-in-the-loop compliance review.

---

## Problem Statement & Solution

Enterprise procurement teams manually review vendor tax certificates, corporate registration documents, and bank proofs across multiple jurisdictions—leading to slow onboarding, duplicate vendor records, and inconsistent compliance audits.

**VendorFlow AI** solves this with:
1. **Real Document Ingestion & Extraction**: Parses uploaded PDFs (`pdf-parse`) and images (`tesseract.js` OCR fallback) using deterministic regex extraction plus optional Gemini structured JSON parsing.
2. **Deterministic Decision Engine (`vendorValidationService.js`)**: Evaluates country-configurable tax/registration formats, required documents, cross-document consistency, bank account holder matching, and duplicate vendor detection. **AI is strictly advisory and never independently approves or rejects a vendor.**
3. **Live 9-Stage SSE Workflow**: Streams real backend execution progress from MongoDB over Server-Sent Events (`EventSource`), storing complete execution history and immutable audit logs.
4. **Human-in-the-Loop Admin Review**: Allows procurement admins to inspect extracted fields, view uploaded files, edit generated vendor follow-up drafts, and approve/reject with mandatory audit reasons.

---

## Architecture & Workflow Diagram

```mermaid
flowchart TD
    A["Vendor Registration & Document Upload (React + Multer)"] --> B["Persist VendorApplication & Document Metadata (MongoDB)"]
    B --> C["Initialize 9-Stage WorkflowExecution & Open SSE Stream"]
    C --> D["Stage 1-2: Validate Mandatory Fields"]
    D --> E["Stage 3-4: Extract PDF Text / OCR + Optional Gemini JSON"]
    E -->|Unreadable / Corrupted| F["Flag Document MANUAL_REVIEW (No Crash)"]
    E -->|Extracted| G["Stage 5: Duplicate Vendor Detection (Vendor & Applications)"]
    F --> G
    G --> H["Stage 6-7: Cross-Check Company Name, Tax ID, Bank Holder & Country Rules"]
    H --> I{"Stage 8: Deterministic Decision Engine"}
    I -->|"All Checks Pass"| J["APPROVED -> Create Active Vendor"]
    I -->|"Missing Docs / Mismatch / Unreadable"| K["PENDING -> Generate Follow-Up Draft & Queue Review"]
    I -->|"Invalid Tax/Reg ID or Confirmed Duplicate"| L["REJECTED -> Block Duplicate Onboarding"]
    J --> M["Stage 9: Persist Execution History & AuditLog"]
    K --> M
    L --> M
```

---

## Technology Stack

- **Frontend**: React 19, Vite, Tailwind CSS v4, React Router, Axios, Lucide React
- **Backend**: Node.js, Express.js, Mongoose (MongoDB), Multer, `pdf-parse`, `tesseract.js`, Helmet, Express Rate Limit
- **AI Integration**: Configurable Gemini REST API (`GEMINI_API_KEY`) with `AbortController` timeout, bounded retries, strict JSON validation, and deterministic fallback
- **Authentication & Security**: HTTP-only signed JWT cookies, `bcryptjs` password hashing, RBAC (`admin` vs `vendor`), bank account masking (`****1234`) & SHA-256 hashing, sensitive digit scrubbing before LLM prompts
- **Testing**: Vitest, Supertest, `mongodb-memory-server`

---

## Database Models (`backend/src/models/`)

- **`User`**: Name, unique lowercase email, `bcryptjs` password hash, role (`admin` | `vendor`).
- **`Vendor`**: Active approved vendor directory (`vendorCode`, `normalizedCompanyName`, `country` + `taxRegistrationNumber` unique compound index, masked bank details).
- **`VendorApplication`**: Full submission profile, masked + hashed bank details, `status` (`SUBMITTED` | `PROCESSING` | `APPROVED` | `PENDING` | `REJECTED`), `decision` breakdown, `duplicateMatch`, `followUpMessage`, `idempotencyKey`.
- **`VendorDocument`**: Uploaded file metadata, `extractionStatus`, `extractionMethod`, sanitized `rawTextPreview`, `extractedData`, `extractionError`.
- **`WorkflowExecution`**: Unique `executionId`, 9 persisted stage objects with `startedAt`/`completedAt`/`result`/`error`, `validationResults`, `aiExtractionResults`, `finalDecision`.
- **`AuditLog`**: Immutable action trail (`VENDOR_SUBMITTED`, `DOCUMENT_UPLOADED`, `REVIEW_STARTED`, `VALIDATION_COMPLETED`, `STATUS_CHANGED`, `ADMIN_APPROVED`, `ADMIN_REJECTED`, `INFO_REQUESTED`, `FOLLOWUP_UPDATED`, `BUSINESS_RULE_UPDATED`).
- **`BusinessRule`**: Country-configurable regex patterns (`IN`, `US`, `GB`, `SG`, `DEFAULT`), required document categories, `autoApproveEnabled`, `strictNameMatch`.

---

## Key REST API Endpoints

| Method | Endpoint | Access | Purpose |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/auth/register` | Public | Register a new vendor account |
| `POST` | `/api/auth/login` | Public | Authenticate & set HTTP-only JWT cookie |
| `POST` | `/api/auth/logout` | Public | Clear session cookie |
| `GET` | `/api/auth/me` | Authenticated | Get current signed-in user |
| `POST` | `/api/vendors/applications` | Auth | Submit vendor application (with idempotency guard) |
| `GET` | `/api/vendors/applications` | Auth | List paginated applications (scoped for vendors, all for admins) |
| `GET` | `/api/vendors/applications/:id` | Auth | Get application details, documents, executions, and audit logs |
| `POST` | `/api/vendors/applications/:id/documents` | Auth | Upload PDF/image supporting documents |
| `GET` | `/api/vendors/applications/:id/documents/:docId/file` | Auth | Download/view uploaded document |
| `POST` | `/api/vendors/applications/:id/review` | Auth | Run 9-stage onboarding workflow (`?async=true` for SSE) |
| `GET` | `/api/workflows/:executionId` | Auth | Inspect full workflow execution record |
| `GET` | `/api/workflows/:executionId/events` | Auth | Real-time Server-Sent Events (SSE) progress stream |
| `GET` | `/api/dashboard/summary` | Admin | Real MongoDB KPI counts, recent applications, and audit logs |
| `POST` | `/api/admin/applications/:id/approve` | Admin | Manually approve application (reason required, blocks duplicates) |
| `POST` | `/api/admin/applications/:id/reject` | Admin | Manually reject application (reason required) |
| `POST` | `/api/admin/applications/:id/request-information` | Admin | Request info & save follow-up message |
| `PATCH` | `/api/admin/applications/:id/follow-up` | Admin | Edit & save vendor follow-up message |
| `GET` / `PUT` | `/api/rules` / `/api/rules/:countryCode` | Auth / Admin | Read or configure country validation rules |

---

## Installation & Local Setup

### 1. Install Dependencies
```bash
npm run install:all
```

### 2. Configure Environment Variables
Copy `.env.example` to `.env` (or `backend/.env`):
```bash
cp .env.example backend/.env
```
Set `MONGODB_URI` to your local MongoDB or MongoDB Atlas connection string. Optionally set `GEMINI_API_KEY` (if omitted, the system cleanly uses deterministic extraction and explanations).

### 3. Seed Demo Data (5 Realistic Vendor Applications)
```bash
npm run seed
```
*(If you do not have MongoDB installed locally, you can evaluate the backend with `USE_IN_MEMORY_DB=true` via `npm run dev:backend:memory`—note that in-memory mode resets when the process stops, whereas `MONGODB_URI` persists across restarts.)*

**Demo Credentials:**
- **Admin:** `admin@vendorflow.ai` / `Admin@12345`
- **Vendor:** `vendor@abctech.demo` / `Vendor@12345`

### 4. Run Backend & Frontend
Terminal 1 (Backend on `http://localhost:5001`):
```bash
npm run dev:backend
```
Terminal 2 (Frontend on `http://localhost:5173`):
```bash
npm run dev:frontend
```

### 5. Run Automated Tests
```bash
npm test
```

---

## Implemented Edge Cases

1. **Missing Tax Document**: Workflow marks `REQUIRED_DOCUMENTS` as `REVIEW`, assigns `PENDING`, lists the missing certificate, and drafts a vendor follow-up message.
2. **Bank Account Holder Mismatch**: `BANK_HOLDER_CONSISTENCY` flags `REVIEW`, sets `manualReviewRequired: true`, and queues the application for admin verification.
3. **Duplicate Vendor Detection**: Matches across normalized company name, tax ID, and registration number against `Vendor` and `VendorApplication` records, assigns `REJECTED`, shows the matched reference (`VND-...` / `VFA-...`), and blocks manual duplicate approval (`409 Conflict`).
4. **Unreadable / Corrupted Document**: PDF signature/parser failures or OCR failures never crash the workflow; the document is marked `MANUAL_REVIEW` with `extractionError` recorded, and the application is routed to `PENDING`.
5. **AI API Failure / Timeout & Security**: Bounded retries + timeout fallback ensure uninterrupted operation; raw bank account numbers are masked (`****1234`), hashed, and scrubbed before any LLM prompt.

---

## Known Limitations & Future Improvements

- **Local Disk Storage**: Uploaded files are currently stored in `backend/uploads/`; in multi-instance cloud deployments (Render/AWS), swap Multer disk storage for S3/GCS signed uploads.
- **Email Delivery**: Follow-up messages are drafted, stored, and editable with copy-to-clipboard; integrating Nodemailer/SES with explicit admin send confirmation is the next step.
- **Scanned PDF Rasterization**: Image uploads run through Tesseract OCR directly, while image-only scanned PDFs are routed to `MANUAL_REVIEW` unless a PDF-to-image rasterizer (`pdftoppm` / `pdf-img-convert`) is installed on the host.
