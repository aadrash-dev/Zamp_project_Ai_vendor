import mongoose from 'mongoose';

const auditLogSchema = new mongoose.Schema(
  {
    application: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'VendorApplication',
      index: true,
    },
    applicationCode: {
      type: String,
      default: '',
      index: true,
    },
    executionId: {
      type: String,
      default: '',
    },
    actor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
    actorEmail: {
      type: String,
      default: 'system',
    },
    actorRole: {
      type: String,
      default: 'system',
    },
    action: {
      type: String,
      enum: [
        'VENDOR_SUBMITTED',
        'DOCUMENT_UPLOADED',
        'REVIEW_STARTED',
        'VALIDATION_COMPLETED',
        'STATUS_CHANGED',
        'ADMIN_APPROVED',
        'ADMIN_REJECTED',
        'MANUAL_REVIEW_COMPLETED',
        'INFO_REQUESTED',
        'FOLLOWUP_UPDATED',
        'BUSINESS_RULE_UPDATED',
      ],
      required: true,
      index: true,
    },
    previousStatus: {
      type: String,
      default: '',
    },
    newStatus: {
      type: String,
      default: '',
    },
    reason: {
      type: String,
      default: '',
    },
    details: {
      type: mongoose.Schema.Types.Mixed,
    },
  },
  { timestamps: true }
);

auditLogSchema.index({ createdAt: -1 });

const AuditLog = mongoose.model('AuditLog', auditLogSchema);
export default AuditLog;
