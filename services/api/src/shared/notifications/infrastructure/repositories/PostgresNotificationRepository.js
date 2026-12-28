import INotificationRepository from "../../domain/repositories/INotificationRepository.js";

const own = `
    n.recipient_user_id = $1 AND n.tenant_id IS NOT DISTINCT FROM $2::uuid
    AND EXISTS (
        SELECT 1 FROM users u
        WHERE u.id = $1 AND u.tenant_id IS NOT DISTINCT FROM $2::uuid
          AND u.account_type = $3 AND u.status = 'active' AND u.deleted_at IS NULL
    )`;

const params = user => [user.id, user.tenantId, user.accountType];

export default class PostgresNotificationRepository extends INotificationRepository {
    constructor(pool) {
        super();
        this.pool = pool;
    }

    async createMany(data, client) {
        const { tenantId, recipientUserIds, actorUserId } = data;
        const ids = [...new Set([...recipientUserIds, actorUserId].filter(Boolean))];
        const users = await client.query(`
            SELECT u.id FROM users u JOIN roles r ON r.id = u.role_id
            WHERE u.id = ANY($1::uuid[]) AND u.tenant_id IS NOT DISTINCT FROM $2::uuid
              AND u.status = 'active' AND u.deleted_at IS NULL
              AND (($2 IS NULL AND u.account_type = 'platform_admin' AND r.name = 'SUPER_ADMIN')
                OR ($2 IS NOT NULL AND u.account_type IN ('tenant_owner','tenant_manager','tenant_user')))
            ORDER BY u.id FOR SHARE OF u`, [ids, tenantId]);
        if (users.rowCount !== ids.length) {
            throw Object.assign(new Error("Invalid notification audience"), { statusCode: 403 });
        }

        const result = await client.query(`
            INSERT INTO notifications (tenant_id, recipient_user_id, actor_user_id, type,
                title, message, entity_type, entity_id, metadata, deduplication_key)
            SELECT $1, recipient, $3, $4, $5, $6, $7, $8, $9, $10
            FROM unnest($2::uuid[]) AS recipient ORDER BY recipient
            ON CONFLICT (recipient_user_id, deduplication_key)
                WHERE deduplication_key IS NOT NULL DO NOTHING
            RETURNING id, recipient_user_id`, [
            tenantId, recipientUserIds, actorUserId, data.type, data.title, data.message,
            data.entityType, data.entityId, data.metadata, data.deduplicationKey
        ]);
        return result.rows;
    }

    async list(user, { unread, limit, offset }) {
        const result = await this.pool.query(`
            SELECT n.id, n.type, n.title, n.message, n.read_at, n.created_at,
                   COALESCE(n.metadata->'important' = 'true'::jsonb, false) AS important
            FROM notifications n WHERE ${own}
              AND ($4::boolean IS NULL OR (n.read_at IS NULL) = $4)
            ORDER BY n.created_at DESC, n.id DESC LIMIT $5 OFFSET $6`,
            [...params(user), unread, limit, offset]);
        return result.rows;
    }

    async unreadCount(user) {
        const { rows } = await this.pool.query(`
            SELECT count(*)::int AS count FROM notifications n
            WHERE ${own} AND n.read_at IS NULL`, params(user));
        return rows[0].count;
    }

    async markRead(user, id, client) {
        const { rows } = await client.query(`
            UPDATE notifications n SET read_at = COALESCE(n.read_at, now())
            WHERE ${own} AND n.id = $4 RETURNING n.id, n.read_at`, [...params(user), id]);
        return rows[0];
    }

    async markAllRead(user, client) {
        const result = await client.query(`
            UPDATE notifications n SET read_at = now()
            WHERE ${own} AND n.read_at IS NULL`, params(user));
        return result.rowCount;
    }
}
