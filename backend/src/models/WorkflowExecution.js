import mongoose from 'mongoose';

const workflowStageSchema = new mongoose.Schema(
  {
    stageNumber: { type: Number, required: true },
    key: { type: String, required: true },
    label: { type: String, required: true },
    status: {
      type: String,
      enum: ['pending', 'running', 'completed', 'failed', 'review'],
      default: 'pending',
    },
    startedAt: { type: Date },
    completedAt: { type: Date },
    result: { type: String, default: '' },
    error: { type: String, default: '' },
    metadata: { type: mongoose.Schema.Types.Mixed },
  },
  { _id: false }
);

const workflowExecutionSchema = new mongoose.Schema(
  {
    executionId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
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
    triggeredBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
    status: {
      type: String,
      enum: ['RUNNING', 'COMPLETED', 'FAILED'],
      default: 'RUNNING',
      index: true,
    },
    startedAt: {
      type: Date,
      default: Date.now,
    },
    completedAt: {
      type: Date,
    },
    retryCount: {
      type: Number,
      default: 0,
    },
    retryOfExecutionId: {
      type: String,
      default: '',
    },
    stages: {
      type: [workflowStageSchema],
      default: [],
    },
    validationResults: {
      type: mongoose.Schema.Types.Mixed,
    },
    aiExtractionResults: {
      type: mongoose.Schema.Types.Mixed,
    },
    finalDecision: {
      type: mongoose.Schema.Types.Mixed,
    },
    errorDetails: {
      type: String,
      default: '',
    },
  },
  { timestamps: true }
);

workflowExecutionSchema.index({ application: 1, createdAt: -1 });

const WorkflowExecution = mongoose.model('WorkflowExecution', workflowExecutionSchema);
export default WorkflowExecution;
