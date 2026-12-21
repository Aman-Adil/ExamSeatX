import { query } from '../config/db.js';

/**
 * Append-only audit log writer.
 * Can optionally receive a transaction client (`client`) to participate in an ACID transaction.
 */
export async function logAudit(
  { actorId = null, actorRole = null, action, entityType, entityId = null, reasonNote = null, metadata = {} },
  client = null
) {
  const executor = client ?? { query };
  const { rows } = await executor.query(
    `INSERT INTO audit_logs (actor_id, actor_role, action, entity_type, entity_id, reason_note, metadata)
     VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)
     RETURNING id, created_at`,
    [actorId, actorRole, action, entityType, entityId, reasonNote, JSON.stringify(metadata)]
  );
  return rows[0];
}
