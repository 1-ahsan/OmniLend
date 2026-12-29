export default class PostgresSaleApprovalPolicyRepository {
    async current(tenantId, client) {
        const { rows } = await client.query(`
            SELECT minimum_guarantors AS "minimumGuarantors", due_day AS "dueDay"
            FROM sale_approval_policies WHERE tenant_id=$1`, [tenantId]);
        return rows[0] ?? { minimumGuarantors: 0, dueDay: 1 };
    }

    async save(tenantId, policy, client) {
        await client.query(`
            INSERT INTO sale_approval_policies(tenant_id,minimum_guarantors,due_day) VALUES ($1,$2,$3)
            ON CONFLICT (tenant_id) DO UPDATE SET minimum_guarantors=excluded.minimum_guarantors,
                due_day=excluded.due_day`, [tenantId, policy.minimumGuarantors, policy.dueDay]);
    }
}
