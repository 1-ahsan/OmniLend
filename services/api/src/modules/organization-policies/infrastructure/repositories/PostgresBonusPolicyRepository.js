import IBonusPolicyRepository from "../../domain/repositories/IBonusPolicyRepository.js";
import { check } from "../../domain/entities/Designation.js";

export default class PostgresBonusPolicyRepository extends IBonusPolicyRepository {
    constructor(pool) {
        super();
        this.pool = pool;
    }

    async read(actor, filters, client = this.pool) {
        const { policyId, policyKey, bonusType, designationId, day, active, page = 1, limit = null } = filters;
        const { rows } = await client.query(`
            SELECT p.id,p.automatic,p.tenant_id,p.policy_key,p.name,p.description,p.bonus_type,p.calculation_type,
                   p.fixed_amount,p.percentage,p.minimum_qualifying_amount,p.created_by,p.created_at,
                   p.discontinued_at,p.discontinued_by,
                   p.effective_from::text AS effective_from,p.effective_to::text AS effective_to,
                   COALESCE(visible.designation_ids, ARRAY[]::uuid[]) AS designation_ids
            FROM bonus_policies p
            CROSS JOIN LATERAL (
                SELECT array_agg(d.id ORDER BY d.id) AS designation_ids
                FROM bonus_policy_designations a JOIN employee_designations d
                  ON d.tenant_id=a.tenant_id AND d.id=a.designation_id
                WHERE a.tenant_id=p.tenant_id AND a.bonus_policy_id=p.id
                  AND ($2::boolean OR d.branch_id IS NULL OR d.branch_id=$3)
            ) visible
            WHERE p.tenant_id=$1 AND (visible.designation_ids IS NOT NULL OR ($2 AND p.automatic))
              AND ($4::uuid IS NULL OR p.id=$4)
              AND ($5::uuid IS NULL OR p.policy_key=$5)
              AND ($6::text IS NULL OR p.bonus_type=$6)
              AND ($7::uuid IS NULL OR $7=ANY(visible.designation_ids))
              AND (($2 AND $9::boolean IS NULL) OR
                  (daterange(p.effective_from,p.effective_to,'[)') @> $8::date) =
                  CASE WHEN $2 THEN $9 ELSE true END)
            ORDER BY p.effective_from DESC,p.id LIMIT $10 OFFSET $11`,
            [actor.tenantId, actor.owner, actor.branchId, policyId, policyKey, bonusType, designationId,
                day, active, limit, (page - 1) * (limit ?? 0)]);
        return rows;
    }

    async insert(actor, data, policyKey, client) {
        const { rows } = await client.query(`
            INSERT INTO bonus_policies(tenant_id,created_by,policy_key,name,description,bonus_type,
                calculation_type,fixed_amount,percentage,minimum_qualifying_amount,effective_from,effective_to,automatic)
            VALUES ($1,$2,COALESCE($3::uuid,gen_random_uuid()),$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
            RETURNING id`, [actor.tenantId, actor.id, policyKey, data.name, data.description,
            data.bonusType, data.calculationType, data.fixedAmount, data.percentage,
            data.minimumQualifyingAmount, data.effectiveFrom, data.effectiveTo, data.automatic ?? false]);
        const policyId = rows[0].id;
        await client.query(`
            INSERT INTO bonus_policy_designations(tenant_id,bonus_policy_id,designation_id)
            SELECT $1,$2,unnest($3::uuid[])`, [actor.tenantId, policyId, data.designationIds]);
        return (await this.read(actor, { policyId }, client))[0];
    }

    async close(actor, prior, end, discontinue, client) {
        const result = await client.query(`
            UPDATE bonus_policies p SET effective_to=$3,
                discontinued_at=CASE WHEN $4 THEN clock_timestamp() END,
                discontinued_by=CASE WHEN $4 THEN $5::uuid END
            WHERE p.tenant_id=$1 AND p.id=$2 AND p.discontinued_at IS NULL
              AND (p.effective_to IS NULL OR p.effective_to>$3)
              AND NOT EXISTS (SELECT FROM bonus_policies newer
                  WHERE newer.tenant_id=p.tenant_id AND newer.policy_key=p.policy_key
                    AND newer.effective_from>p.effective_from)`,
            [actor.tenantId, prior.id, end, discontinue, actor.id]);
        check(result.rowCount, 409, "Expected the latest version and an earlier end date");
    }

    async resetVersion(actor, prior, end, client) {
        const result = await client.query(`
            UPDATE bonus_policies SET effective_to=$4, discontinued_at=clock_timestamp(), discontinued_by=$5
            WHERE tenant_id=$1 AND policy_key=$2 AND id=$3 AND discontinued_at IS NULL
              AND effective_from <= $4 AND (effective_to IS NULL OR effective_to > $4)`,
            [actor.tenantId, prior.policy_key, prior.id, end, actor.id]);
        check(result.rowCount, 409, "Cannot shorten an already discontinued bonus version");
    }

    async recipients(tenant, ids, client) {
        const { rows } = await client.query(`
            SELECT u.id FROM users u JOIN roles r ON r.id=u.role_id
            JOIN role_permissions rp ON rp.role_id=r.id JOIN permissions p ON p.id=rp.permission_id
            JOIN employees e ON e.tenant_id=u.tenant_id AND e.id=u.employee_id
            LEFT JOIN branches b ON b.id=e.branch_id AND b.tenant_id=e.tenant_id
            WHERE u.tenant_id=$1 AND u.account_type='tenant_manager' AND r.name='MANAGER'
              AND u.status='active' AND u.deleted_at IS NULL AND p.code='bonus-policy:view'
              AND e.role='manager' AND e.employment_status='active'
              AND (e.branch_id IS NULL OR (b.status='active' AND b.deleted_at IS NULL))
              AND EXISTS (SELECT FROM employee_designations d WHERE d.tenant_id=u.tenant_id
                  AND d.id=ANY($2::uuid[]) AND (d.branch_id IS NULL OR d.branch_id=e.branch_id))
            ORDER BY u.id FOR SHARE OF u,e,rp`, [tenant, ids]);
        return rows.map(row => row.id);
    }
}
