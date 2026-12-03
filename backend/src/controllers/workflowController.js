import mongoose from 'mongoose';
import WorkflowExecution from '../models/WorkflowExecution.js';
import VendorApplication from '../models/VendorApplication.js';
import { AppError } from '../middleware/errorMiddleware.js';
import { subscribeToExecution } from '../services/workflowEngineService.js';

async function verifyExecutionAccess(execution, user) {
  if (user.role === 'admin') return;
  const app = await VendorApplication.findById(execution.application).select('submittedBy');
  if (!app || app.submittedBy.toString() !== user._id.toString()) {
    throw new AppError('Forbidden: cannot view workflow for another vendor', 403);
  }
}

export async function getExecutionById(req, res, next) {
  try {
    const execution = await WorkflowExecution.findOne({
      executionId: req.params.executionId,
    }).populate('triggeredBy', 'name email role');

    if (!execution) {
      throw new AppError('Workflow execution not found', 404);
    }

    await verifyExecutionAccess(execution, req.user);

    res.json({ execution });
  } catch (err) {
    next(err);
  }
}

export async function listExecutionsForApplication(req, res, next) {
  try {
    const idOrCode = req.params.applicationId;
    let application = null;
    if (mongoose.Types.ObjectId.isValid(idOrCode)) {
      application = await VendorApplication.findById(idOrCode);
    }
    if (!application) {
      application = await VendorApplication.findOne({
        applicationId: String(idOrCode).trim().toUpperCase(),
      });
    }
    if (!application) {
      throw new AppError('Vendor application not found', 404);
    }

    if (
      req.user.role !== 'admin' &&
      application.submittedBy.toString() !== req.user._id.toString()
    ) {
      throw new AppError('Forbidden', 403);
    }

    const executions = await WorkflowExecution.find({ application: application._id }).sort({
      createdAt: -1,
    });
    res.json({ executions });
  } catch (err) {
    next(err);
  }
}

export async function streamExecutionEvents(req, res, next) {
  try {
    const { executionId } = req.params;
    const execution = await WorkflowExecution.findOne({ executionId });
    if (!execution) {
      throw new AppError('Workflow execution not found', 404);
    }

    await verifyExecutionAccess(execution, req.user);

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const sendEvent = (eventName, data) => {
      res.write(`event: ${eventName}\n`);
      res.write(`data: ${JSON.stringify(data)}\n\n`);
    };

    // Send immediate snapshot so client gets current real DB state
    sendEvent('snapshot', {
      executionId: execution.executionId,
      executionStatus: execution.status,
      stages: execution.stages,
      finalDecision: execution.finalDecision || null,
      errorDetails: execution.errorDetails || '',
    });

    if (execution.status === 'COMPLETED' || execution.status === 'FAILED') {
      sendEvent(
        execution.status === 'COMPLETED' ? 'workflow_completed' : 'workflow_failed',
        {
          executionId: execution.executionId,
          executionStatus: execution.status,
          finalDecision: execution.finalDecision || null,
          error: execution.errorDetails || '',
          stages: execution.stages,
        }
      );
      res.end();
      return;
    }

    const unsubscribe = subscribeToExecution(executionId, (payload) => {
      sendEvent(payload.type, payload);
      if (payload.type === 'workflow_completed' || payload.type === 'workflow_failed') {
        clearInterval(heartbeat);
        unsubscribe();
        res.end();
      }
    });

    const heartbeat = setInterval(() => {
      res.write(': heartbeat\n\n');
    }, 15000);

    req.on('close', () => {
      clearInterval(heartbeat);
      unsubscribe();
    });
  } catch (err) {
    next(err);
  }
}
