
import IAuditLogRepository from
    '../../domain/interfaces/IAduditLogRepository.js';

export default class PostgresAuditLogRepository
    extends IAuditLogRepository {

    constructor(pool) {
        super();
        this.pool = pool;
    }

    async hasVersionedEvent({ tenantId, branchId, actorUserId, entityType, entityId, action, version }, client) {
        if (typeof client?.query !== "function" || client.getTransactionStatus?.() !== "T") {
            throw new Error("Audit evidence requires an active transaction");
        }
        const result = await client.query(`SELECT FROM audit_logs
            WHERE tenant_id=$1 AND branch_id=$2 AND actor_user_id=$3 AND entity_type=$4
            AND entity_id=$5 AND action=$6 AND new_values->>'version'=$7 LIMIT 1`,
            [tenantId, branchId, actorUserId, entityType, entityId, action, String(version)]);
        return result.rowCount === 1;
    }

    // Create audit log
    async create(auditLog, client = this.pool) {

        const query = `
            INSERT INTO audit_logs (
                tenant_id,
                actor_user_id,
                branch_id,
                action,
                entity_type,
                entity_id,
                old_values,
                new_values,
                metadata
            )
            VALUES (
                $1, $2, $3, $4, $5,
                $6, $7, $8, $9
            )
            RETURNING *;
        `;

        const values = [
            auditLog.tenantId,
            auditLog.userId ?? null,
            auditLog.branchId ?? null,
            auditLog.action,
            auditLog.entityType,
            auditLog.entityId,
            auditLog.oldValues ?? null,
            auditLog.newValues ?? null,
            auditLog.metadata ?? {}
        ];

        const result = await client.query(query, values);

        return result.rows[0];
    }

    // Find a specific audit log
    async findById(id, tenantId, client = this.pool) {

        const query = `
            SELECT *
            FROM audit_logs
            WHERE id = $1
              AND tenant_id = $2;
        `;

        const result = await client.query(query, [
            id,
            tenantId
        ]);

        return result.rows[0] || null;
    }

    // Find audit logs belonging to a tenant
    async findByTenant(
        tenantId,
        filters = {},
        client = this.pool
    ) {

        const conditions = ['tenant_id = $1'];
        const values = [tenantId];

        const addCondition = (column, value) => {
            values.push(value);
            conditions.push(
                `${column} = $${values.length}`
            );
        };

        if (filters.action) {
            addCondition('action', filters.action);
        }

        if (filters.entityType) {
            addCondition('entity_type', filters.entityType);
        }

        if (filters.entityId) {
            addCondition('entity_id', filters.entityId);
        }

        if (filters.actorUserId) {
            addCondition('actor_user_id', filters.actorUserId);
        }

        if (filters.branchId) {
            addCondition('branch_id', filters.branchId);
        }

        if (filters.from) {
            values.push(filters.from);
            conditions.push(
                `created_at >= $${values.length}`
            );
        }

        if (filters.to) {
            values.push(filters.to);
            conditions.push(
                `created_at <= $${values.length}`
            );
        }

        const limit = Math.min(
            Math.max(Number(filters.limit) || 20, 1),
            100
        );

        const offset = Math.max(
            Number(filters.offset) || 0,
            0
        );

        values.push(limit);
        const limitIndex = values.length;

        values.push(offset);
        const offsetIndex = values.length;

        const query = `
            SELECT *
            FROM audit_logs
            WHERE ${conditions.join(' AND ')}
            ORDER BY created_at DESC, id DESC
            LIMIT $${limitIndex}
            OFFSET $${offsetIndex};
        `;

        const result = await client.query(query, values);

        return result.rows;
    }
}
