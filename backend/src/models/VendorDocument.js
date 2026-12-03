import mongoose from 'mongoose';

const vendorDocumentSchema = new mongoose.Schema(
  {
    application: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'VendorApplication',
      required: true,
      index: true,
    },
    applicationCode: {
      type: String,
      required: true,
      index: true,
    },
    category: {
      type: String,
      enum: ['tax_certificate', 'company_registration', 'bank_proof', 'compliance_other'],
      required: true,
    },
    detectedCategory: {
      type: String,
      default: '',
    },
    originalName: {
      type: String,
      required: true,
    },
    storedName: {
      type: String,
      required: true,
    },
    mimeType: {
      type: String,
      required: true,
    },
    sizeBytes: {
      type: Number,
      required: true,
    },
    filePath: {
      type: String,
      required: true,
    },
    extractionStatus: {
      type: String,
      enum: ['PENDING', 'COMPLETED', 'FAILED', 'MANUAL_REVIEW'],
      default: 'PENDING',
    },
    extractionMethod: {
      type: String,
      enum: ['pdf-parse', 'ocr', 'text', 'none'],
      default: 'none',
    },
    rawTextPreview: {
      type: String,
      default: '',
    },
    extractedData: {
      documentType: { type: String, default: '' },
      companyName: { type: String, default: '' },
      taxId: { type: String, default: '' },
      registrationNumber: { type: String, default: '' },
      accountHolderName: { type: String, default: '' },
      bankName: { type: String, default: '' },
      country: { type: String, default: '' },
      confidence: { type: Number, default: 0 },
      inconsistencies: { type: [String], default: [] },
      extractionSource: {
        type: String,
        enum: ['ai', 'deterministic', 'hybrid', 'none'],
        default: 'none',
      },
    },
    extractionError: {
      type: String,
      default: '',
    },
    aiError: {
      type: String,
      default: '',
    },
  },
  { timestamps: true }
);

vendorDocumentSchema.set('toJSON', {
  transform: (_doc, ret) => {
    delete ret.filePath;
    delete ret.__v;
    return ret;
  },
});

const VendorDocument = mongoose.model('Document', vendorDocumentSchema);
export default VendorDocument;
