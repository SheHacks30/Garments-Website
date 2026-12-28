import AuditLog from '../models/AuditLog.js';

const clean = (value) => {
  if (value === undefined || value === null) return value;
  if (typeof value?.toObject === 'function') return value.toObject();
  return value;
};

export async function recordAudit(req, payload) {
  try {
    await AuditLog.create({
      actor: req.user?._id || null,
      actorName: req.user?.name || 'System',
      actorRole: req.user?.role || 'system',
      action: payload.action,
      entityType: payload.entityType,
      entityId: payload.entityId || null,
      entityLabel: payload.entityLabel || '',
      before: clean(payload.before),
      after: clean(payload.after),
      metadata: clean(payload.metadata),
      ipAddress: req.ip || '',
      userAgent: String(req.headers?.['user-agent'] || '').slice(0, 500),
    });
  } catch (error) {
    console.error('[audit] Failed to write audit event:', error.message);
    throw error;
  }
}
