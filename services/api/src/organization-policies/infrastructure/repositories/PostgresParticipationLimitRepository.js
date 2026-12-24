import IParticipationLimitRepository from "../../domain/repositories/IParticipationLimitRepository.js";

const fields = `id, max_customer_participation AS "maxCustomerParticipation",
    max_guarantor_participation AS "maxGuarantorParticipation",
    max_combined_participation AS "maxCombinedParticipation", created_by AS "createdBy",
    to_char(effective_from AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "effectiveFrom",
    to_char(effective_to AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "effectiveTo"`;

export default class PostgresParticipationLimitRepository extends IParticipationLimitRepository {
    async current(tenant, client) {
        // Publication is immediate. Only the latest committed version is open.
        return (await client.query(`SELECT ${fields} FROM participation_limit_policies
            WHERE tenant_id=$1 AND effective_to IS NULL`, [tenant])).rows[0];
    }

    async history(tenant, page, limit, client) {
        return (await client.query(`SELECT ${fields} FROM participation_limit_policies
            WHERE tenant_id=$1 ORDER BY effective_from DESC LIMIT $2 OFFSET $3`,
            [tenant, limit, (page - 1) * limit])).rows;
    }

    async publish(actor, previous, limits, client) {
        // Keep the exact microsecond boundary in PostgreSQL, even if the clock moves backwards.
        const result = await client.query(`WITH closed AS (
            UPDATE participation_limit_policies SET effective_to =
                greatest(clock_timestamp(), effective_from + interval '1 microsecond')
            WHERE tenant_id=$1 AND id=$2 AND effective_to IS NULL RETURNING effective_to
        )
        INSERT INTO participation_limit_policies(tenant_id,created_by,max_customer_participation,
            max_guarantor_participation,max_combined_participation,effective_from)
        SELECT $1,$3,$4,$5,$6,coalesce((SELECT effective_to FROM closed),clock_timestamp())
        WHERE $2::uuid IS NULL OR EXISTS (SELECT FROM closed)
        RETURNING ${fields}`, [actor.tenantId,previous?.id,actor.id,limits.maxCustomerParticipation,
            limits.maxGuarantorParticipation,limits.maxCombinedParticipation]);
        return result.rows[0];
    }

    async recipients(tenant, client) {
        return (await client.query(`SELECT u.id FROM users u JOIN roles r ON r.id=u.role_id
            JOIN role_permissions rp ON rp.role_id=r.id JOIN permissions p ON p.id=rp.permission_id
            WHERE u.tenant_id=$1 AND u.account_type='tenant_owner' AND r.name='OWNER'
              AND p.code='participation-limit:view' AND u.status='active' AND u.deleted_at IS NULL
            ORDER BY u.id FOR SHARE OF u,rp`, [tenant])).rows.map(row => row.id);
    }

    async counts(tenant, lookups, draftId, client) {
        const { rows } = await client.query(`SELECT cnic_lookup,
            count(*) FILTER (WHERE position=0) AS customer,
            count(*) FILTER (WHERE position>0) AS guarantor
            FROM sale_draft_participants WHERE tenant_id=$1 AND cnic_lookup=ANY($2::bytea[])
              AND draft_id IS DISTINCT FROM $3::uuid GROUP BY cnic_lookup`, [tenant,lookups,draftId]);
        return new Map(rows.map(row => [row.cnic_lookup.toString("hex"), {
            customer: Number(row.customer), guarantor: Number(row.guarantor)
        }]));
    }
}
