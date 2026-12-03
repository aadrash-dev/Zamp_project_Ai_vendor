import mongoose from 'mongoose';

const businessRuleSchema = new mongoose.Schema(
  {
    countryCode: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true,
      index: true,
    },
    countryName: {
      type: String,
      required: true,
      trim: true,
    },
    taxIdLabel: {
      type: String,
      required: true,
      default: 'Tax ID',
    },
    taxIdPattern: {
      type: String,
      required: true,
    },
    taxIdExample: {
      type: String,
      required: true,
    },
    regNumberLabel: {
      type: String,
      required: true,
      default: 'Company Registration Number',
    },
    regNumberPattern: {
      type: String,
      required: true,
    },
    regNumberExample: {
      type: String,
      required: true,
    },
    bankCodeLabel: {
      type: String,
      default: 'IFSC / SWIFT',
    },
    bankCodePattern: {
      type: String,
      default: '^[A-Z0-9]{6,15}$',
    },
    requiredDocumentCategories: {
      type: [String],
      default: ['tax_certificate', 'company_registration', 'bank_proof'],
    },
    autoApproveEnabled: {
      type: Boolean,
      default: true,
    },
    strictNameMatch: {
      type: Boolean,
      default: true,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
  },
  { timestamps: true }
);

const BusinessRule = mongoose.model('BusinessRule', businessRuleSchema);
export default BusinessRule;
