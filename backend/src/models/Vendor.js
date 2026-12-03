import mongoose from 'mongoose';

const vendorSchema = new mongoose.Schema(
  {
    vendorCode: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    companyName: {
      type: String,
      required: true,
      trim: true,
    },
    normalizedCompanyName: {
      type: String,
      required: true,
      index: true,
    },
    businessEmail: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
    },
    phoneNumber: {
      type: String,
      required: true,
      trim: true,
    },
    country: {
      type: String,
      required: true,
      uppercase: true,
      trim: true,
      index: true,
    },
    taxRegistrationNumber: {
      type: String,
      required: true,
      uppercase: true,
      trim: true,
      index: true,
    },
    companyRegistrationNumber: {
      type: String,
      required: true,
      uppercase: true,
      trim: true,
      index: true,
    },
    bankDetails: {
      accountHolderName: { type: String, required: true, trim: true },
      bankName: { type: String, required: true, trim: true },
      accountNumberMasked: { type: String, required: true },
      accountNumberLast4: { type: String, required: true },
      accountNumberHash: { type: String, required: true },
      ifscOrSwift: { type: String, trim: true, uppercase: true },
    },
    status: {
      type: String,
      enum: ['ACTIVE', 'SUSPENDED', 'INACTIVE'],
      default: 'ACTIVE',
      index: true,
    },
    sourceApplication: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'VendorApplication',
    },
    sourceApplicationId: {
      type: String,
    },
    approvedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
    approvedAt: {
      type: Date,
      default: Date.now,
    },
  },
  { timestamps: true }
);

vendorSchema.index({ country: 1, taxRegistrationNumber: 1 }, { unique: true });

vendorSchema.set('toJSON', {
  transform: (_doc, ret) => {
    if (ret.bankDetails) {
      delete ret.bankDetails.accountNumberHash;
    }
    delete ret.__v;
    return ret;
  },
});

const Vendor = mongoose.model('Vendor', vendorSchema);
export default Vendor;
