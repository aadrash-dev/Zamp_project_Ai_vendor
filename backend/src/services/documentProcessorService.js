import fs from 'fs';
import { createRequire } from 'module';
import { scrubSensitiveNumbers } from '../utils/masking.js';
import { extractDocumentFieldsWithAI } from './aiService.js';

const require = createRequire(import.meta.url);
// Import core parser directly to avoid pdf-parse's debug entry snippet
const pdfParse = require('pdf-parse/lib/pdf-parse.js');

/**
 * Deterministic regex/keyword extraction from document text.
 * Serves as primary parser when AI is unconfigured and cross-check when AI runs.
 */
export function deterministicExtractFromText(rawText = '', uploadedCategory = 'compliance_other') {
  const text = String(rawText || '');
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const fullLower = text.toLowerCase();

  let documentType = uploadedCategory || 'compliance_other';
  if (
    fullLower.includes('tax registration') ||
    fullLower.includes('gstin') ||
    fullLower.includes('employer identification') ||
    fullLower.includes('vat certificate') ||
    fullLower.includes('tax certificate')
  ) {
    documentType = 'tax_certificate';
  } else if (
    fullLower.includes('certificate of incorporation') ||
    fullLower.includes('company registration') ||
    fullLower.includes('corporate registration') ||
    fullLower.includes('articles of incorporation')
  ) {
    documentType = 'company_registration';
  } else if (
    fullLower.includes('bank statement') ||
    fullLower.includes('bank proof') ||
    fullLower.includes('account holder') ||
    fullLower.includes('void cheque') ||
    fullLower.includes('cancelled cheque')
  ) {
    documentType = 'bank_proof';
  }

  const extractLabeledValue = (patterns) => {
    for (const line of lines) {
      for (const regex of patterns) {
        const match = line.match(regex);
        if (match && match[1]) {
          return match[1].trim();
        }
      }
    }
    return '';
  };

  const companyName = extractLabeledValue([
    /^(?:company\s*(?:legal)?\s*name|legal\s*name|entity\s*name|business\s*name|registered\s*name)\s*[:\-]\s*(.+)$/i,
  ]);

  const taxId = extractLabeledValue([
    /^(?:tax\s*(?:id|registration\s*(?:number|no)|identifier)|gstin|ein|vat\s*(?:id|number))\s*[:\-]\s*([A-Z0-9-]+)$/i,
  ]).toUpperCase();

  const registrationNumber = extractLabeledValue([
    /^(?:company\s*registration\s*(?:number|no)|registration\s*(?:number|no)|reg\s*(?:no|number)|cin|uen)\s*[:\-]\s*([A-Z0-9-]+)$/i,
  ]).toUpperCase();

  const accountHolderName = extractLabeledValue([
    /^(?:account\s*holder(?:\s*name)?|beneficiary\s*name|account\s*name)\s*[:\-]\s*(.+)$/i,
  ]);

  const bankName = extractLabeledValue([
    /^(?:bank\s*name|financial\s*institution)\s*[:\-]\s*(.+)$/i,
  ]);

  const country = extractLabeledValue([
    /^(?:country|jurisdiction)\s*[:\-]\s*([A-Za-z]{2,3})$/i,
  ]).toUpperCase();

  // Fallback pattern scans across full text if labels were inline
  const fallbackTaxMatch =
    taxId ||
    (text.match(/\b(?:DEMO-TAX-\d{4,8}|\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]|\d{2}-\d{7}|GB\d{9,12})\b/)?.[0] ||
      '');
  const fallbackRegMatch =
    registrationNumber ||
    (text.match(/\b(?:DEMO-REG-\d{4,8}|[UL]\d{5}[A-Z]{2}\d{4}[A-Z]{3}\d{6}|US-[A-Z]{2}-\d{4,10})\b/)?.[0] ||
      '');

  return {
    documentType,
    companyName,
    taxId: fallbackTaxMatch.toUpperCase(),
    registrationNumber: fallbackRegMatch.toUpperCase(),
    accountHolderName,
    bankName,
    country,
    confidence: companyName || fallbackTaxMatch || accountHolderName ? 0.85 : 0.4,
    inconsistencies: [],
  };
}

async function runOcrWithTimeout(filePath, timeoutMs = 8000) {
  const { createWorker } = await import('tesseract.js');
  let worker = null;

  const ocrPromise = (async () => {
    worker = await createWorker('eng', 1, {
      logger: () => {},
    });
    const {
      data: { text },
    } = await worker.recognize(filePath);
    return text || '';
  })();

  const timeoutPromise = new Promise((_, reject) => {
    setTimeout(() => reject(new Error(`OCR timed out after ${timeoutMs}ms`)), timeoutMs);
  });

  try {
    return await Promise.race([ocrPromise, timeoutPromise]);
  } finally {
    if (worker) {
      await worker.terminate().catch(() => {});
    }
  }
}

/**
 * Extracts raw text from a PDF or image file, classifies document, and extracts structured fields.
 * Never throws on bad/corrupted files: instead returns MANUAL_REVIEW with extractionError recorded.
 */
export async function processUploadedDocument(docRecord) {
  const result = {
    extractionStatus: 'PENDING',
    extractionMethod: 'none',
    rawTextPreview: '',
    detectedCategory: docRecord.category,
    extractedData: {
      documentType: docRecord.category,
      companyName: '',
      taxId: '',
      registrationNumber: '',
      accountHolderName: '',
      bankName: '',
      country: '',
      confidence: 0,
      inconsistencies: [],
      extractionSource: 'none',
    },
    extractionError: '',
    aiError: '',
  };

  try {
    if (!docRecord.filePath || !fs.existsSync(docRecord.filePath)) {
      throw new Error('Uploaded file not found on storage disk.');
    }

    const buffer = fs.readFileSync(docRecord.filePath);
    if (!buffer || buffer.length === 0) {
      throw new Error('Uploaded file is empty (0 bytes).');
    }

    let rawText = '';

    if (docRecord.mimeType === 'application/pdf') {
      // Check PDF magic bytes first so corrupted files fail cleanly
      if (!buffer.subarray(0, 5).toString('utf8').startsWith('%PDF-')) {
        throw new Error('Corrupted or invalid PDF header.');
      }

      const parsedPdf = await pdfParse(new Uint8Array(buffer));
      rawText = (parsedPdf?.text || '').trim();
      result.extractionMethod = 'pdf-parse';

      if (!rawText) {
        throw new Error('PDF contains no machine-readable text (likely scanned image PDF requiring manual review).');
      }
    } else if (docRecord.mimeType.startsWith('image/')) {
      result.extractionMethod = 'ocr';
      rawText = (await runOcrWithTimeout(docRecord.filePath)).trim();
      if (!rawText) {
        throw new Error('OCR could not detect readable text in the uploaded image.');
      }
    } else {
      throw new Error(`Unsupported document MIME type: ${docRecord.mimeType}`);
    }

    result.rawTextPreview = scrubSensitiveNumbers(rawText).slice(0, 1200);

    const detData = deterministicExtractFromText(rawText, docRecord.category);
    const aiResult = await extractDocumentFieldsWithAI(rawText, docRecord.category);

    if (aiResult.ok && aiResult.data) {
      const merged = {
        documentType: aiResult.data.documentType !== 'unknown' ? aiResult.data.documentType : detData.documentType,
        companyName: detData.companyName || aiResult.data.companyName,
        taxId: detData.taxId || aiResult.data.taxId,
        registrationNumber: detData.registrationNumber || aiResult.data.registrationNumber,
        accountHolderName: detData.accountHolderName || aiResult.data.accountHolderName,
        bankName: detData.bankName || aiResult.data.bankName,
        country: detData.country || aiResult.data.country,
        confidence: Math.max(detData.confidence, aiResult.data.confidence),
        inconsistencies: aiResult.data.inconsistencies || [],
        extractionSource: 'hybrid',
      };
      result.extractedData = merged;
      result.detectedCategory = merged.documentType;
    } else {
      result.extractedData = {
        ...detData,
        extractionSource: 'deterministic',
      };
      result.detectedCategory = detData.documentType;
      if (aiResult.error && !aiResult.skipped) {
        result.aiError = aiResult.error;
      }
    }

    result.extractionStatus = 'COMPLETED';
    return result;
  } catch (err) {
    result.extractionStatus = 'MANUAL_REVIEW';
    result.extractionError = err.message || 'Document extraction failed';
    return result;
  }
}
