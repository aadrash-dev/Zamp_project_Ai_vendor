import mongoose from 'mongoose';

const checkResultSchema = new mongoose.Schema(
  {
    code: { type: String, required: true },
    name: { type: String, required: true },
    status: {
      type: String,
      enum: ['PASS', 'FAIL', 'REVIEW', 'WARN'],
      required: true,
    },
    detail: { type: String, default: '' },
  },
  { _id: false }
);

const vendorApplicationSchema = new mongoose.Schema(
  {
    applicationId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    submittedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    companyName: {
      type: String,
      required: [true, 'Company legal name is required'],
      trim: true,
      maxlength: 200,
    },
    normalizedCompanyName: {
      type: String,
      required: true,
      index: true,
    },
    companyEmail: {
      type: String,
      required: [true, 'Company email is required'],
      lowercase: true,
      trim: true,
    },
    contactPerson: {
      type: String,
      required: [true, 'Contact person is required'],
      trim: true,
      maxlength: 150,
    },
    phoneNumber: {
      type: String,
      required: [true, 'Phone number is required'],
      trim: true,
      maxlength: 40,
    },
    country: {
      type: String,
      required: [true, 'Country is required'],
      uppercase: true,
      trim: true,
      index: true,
    },
    companyRegistrationNumber: {
      type: String,
      required: [true, 'Company registration number is required'],
      uppercase: true,
      trim: true,
      index: true,
    },
    taxRegistrationNumber: {
      type: String,
      required: [true, 'Tax registration number is required'],
      uppercase: true,
      trim: true,
      index: true,
    },
    bankDetails: {
      accountHolderName: {
        type: String,
        required: [true, 'Account holder name is required'],
        trim: true,
      },
      bankName: {
        type: String,
        required: [true, 'Bank name is required'],
        trim: true,
      },
      accountNumberMasked: {
        type: String,
        required: true,
      },
      accountNumberLast4: {
        type: String,
        required: true,
      },
      accountNumberHash: {
        type: String,
        required: true,
      },
      ifscOrSwift: {
        type: String,
        trim: true,
        uppercase: true,
        default: '',
      },
    },
    status: {
      type: String,
      enum: ['SUBMITTED', 'PROCESSING', 'APPROVED', 'PENDING', 'REJECTED'],
      default: 'SUBMITTED',
      index: true,
    },
    riskLevel: {
      type: String,
      enum: ['LOW', 'MEDIUM', 'HIGH'],
      default: 'MEDIUM',
    },
    manualReviewRequired: {
      type: Boolean,
      default: false,
      index: true,
    },
    decision: {
      status: {
        type: String,
        enum: ['APPROVED', 'PENDING', 'REJECTED'],
      },
      reason: { type: String, default: '' },
      checks: { type: [checkResultSchema], default: [] },
      failedChecks: { type: [String], default: [] },
      warnings: { type: [String], default: [] },
      missingInformation: { type: [String], default: [] },
      recommendedAction: { type: String, default: '' },
      manualReviewRequired: { type: Boolean, default: false },
      aiExplanation: { type: String, default: '' },
      decidedAt: { type: Date },
    },
    duplicateMatch: {
      isDuplicate: { type: Boolean, default: false },
      matchedVendor: { type: mongoose.Schema.Types.ObjectId, ref: 'Vendor' },
      matchedApplication: { type: mongoose.Schema.Types.ObjectId, ref: 'VendorApplication' },
      matchedReferenceCode: { type: String, default: '' },
      matchedCompanyName: { type: String, default: '' },
      matchReasons: { type: [String], default: [] },
    },
    followUpMessage: {
      subject: { type: String, default: '' },
      body: { type: String, default: '' },
      editedByAdmin: { type: Boolean, default: false },
      approvedToSend: { type: Boolean, default: false },
      updatedAt: { type: Date },
    },
    latestExecutionId: {
      type: String,
      default: '',
    },
    reviewedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
    reviewNotes: {
      type: String,
      default: '',
    },
    reviewedAt: {
      type: Date,
    },
    idempotencyKey: {
      type: String,
      sparse: true,
      unique: true,
    },
  },
  { timestamps: true }
);

vendorApplicationSchema.index({ country: 1, taxRegistrationNumber: 1 });
vendorApplicationSchema.index({ createdAt: -1 });

vendorApplicationSchema.set('toJSON', {
  transform: (_doc, ret) => {
    if (ret.bankDetails) {
      delete ret.bankDetails.accountNumberHash;
    }
    delete ret.__v;
    return ret;
  },
});

const VendorApplication = mongoose.model('VendorApplication', vendorApplicationSchema);
export default VendorApplication;
