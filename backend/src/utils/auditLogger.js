import AuditLog from '../models/AuditLog.js';

export async function recordAuditLog({
  application = null,
  applicationCode = '',
  executionId = '',
  actor = null,
  action,
  previousStatus = '',
  newStatus = '',
  reason = '',
  details = {},
}) {
  try {
    await AuditLog.create({
      application: application || undefined,
      applicationCode,
      executionId,
      actor: actor?._id || actor?.id || undefined,
      actorEmail: actor?.email || 'system',
      actorRole: actor?.role || 'system',
      action,
      previousStatus,
      newStatus,
      reason,
      details,
    });
  } catch (err) {
    // Audit logging should not silently drop errors in logs, but should never crash request flow
    console.error('[AuditLog] Failed to record audit event:', err.message);
  }
}
