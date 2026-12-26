import { AuditLog } from '../models/index.js';

export async function logAudit({ req, user, action, entityType, entityId = '', entityRef = '', summary, metadata = null }) {
  try {
    const actor = user || req?.user;
    const ip =
      req?.headers?.['x-forwarded-for']?.split(',')[0]?.trim() ||
      req?.socket?.remoteAddress ||
      '';

    await AuditLog.create({
      user: actor?._id || null,
      userName: actor?.name || actor?.username || 'System',
      action,
      entityType,
      entityId: String(entityId || ''),
      entityRef: String(entityRef || ''),
      summary,
      metadata,
      ipAddress: ip,
    });
  } catch (err) {
    // Audit logging should never crash the primary business action
    console.warn('[AUDIT LOG WARNING]', err.message);
  }
}
