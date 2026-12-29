import { authenticationContext, dueOperatorContext } from "../../../authentication/infrastructure/authenticationContext.js";
import { pool } from "../../../../config/database.js";
import { IRoleRepository } from "../../domain/Repositories/IRoleRepository.js";

export class PostgresRoleRepository extends IRoleRepository {

    // Use the caller's transaction. Employee changes can update the linked user
    // through a trigger, so acquire the employee before the user.
    async lockWriteScope(actor, client) {
        const { tenantId, branchId, employeeId, id } = actor;
        const lock = async (sql, params) => (await client.query(sql, params)).rowCount === 1;
        if (!await lock("SELECT id FROM tenants WHERE id=$1 FOR SHARE", [tenantId])) return false;

        if (branchId !== null && !await lock(
            "SELECT id FROM branches WHERE tenant_id=$1 AND id=$2 FOR SHARE", [tenantId, branchId]
        )) return false;

        if (employeeId !== null) {
            const { rows } = await client.query(`
                SELECT designation_id FROM employees
                WHERE tenant_id=$1 AND id=$2 AND branch_id IS NOT DISTINCT FROM $3::uuid
                FOR SHARE`, [tenantId, employeeId, branchId]);
            if (!rows.length || !await lock(
                "SELECT id FROM employee_designations WHERE tenant_id=$1 AND id=$2 FOR SHARE",
                [tenantId, rows[0].designation_id]
            )) return false;
        }

        return lock(`SELECT u.id FROM users u JOIN roles r ON r.id=u.role_id
            WHERE u.tenant_id=$1 AND u.id=$2 AND u.employee_id IS NOT DISTINCT FROM $3::uuid
            AND u.token_version=$4 AND u.account_type=$5 AND r.name=$6 FOR SHARE OF u,r`,
            [tenantId, id, employeeId, actor.token_version, actor.accountType, actor.role]);
    }

    async lockPlatformScope(actor, client) {
        const result = await client.query(`SELECT u.id FROM users u JOIN roles r ON r.id=u.role_id
            WHERE u.id=$1 AND u.token_version=$2 AND u.tenant_id IS NULL AND u.employee_id IS NULL
            AND u.account_type='platform_admin' AND r.name='SUPER_ADMIN' FOR SHARE OF u,r`,
            [actor.id, actor.token_version]);
        return result.rowCount === 1;
    }

    // Run after any wait for the grant, including the due-transfer time check.
    async isCurrentSession(actor, client, dueOperator = false) {
        const result = await client.query(`SELECT 1 ${dueOperator ? dueOperatorContext : authenticationContext}
            AND u.id=$1 AND u.tenant_id IS NOT DISTINCT FROM $2::uuid AND NOT u.must_change_password
            AND u.token_version=$3 AND u.account_type=$4 AND r.name=$5
            AND u.employee_id IS NOT DISTINCT FROM $6::uuid
            AND e.branch_id IS NOT DISTINCT FROM $7::uuid`,
            [actor.id, actor.tenantId, actor.token_version, actor.accountType,
                actor.role, actor.employeeId, actor.branchId]);
        return result.rowCount === 1;
    }

    async findPermissionsByUserId(userId, client = pool, lockPermission) {

        const query = `
            SELECT p.code

            FROM users u

            JOIN roles r
                ON u.role_id = r.id

            JOIN role_permissions rp
                ON r.id = rp.role_id

            JOIN permissions p
                ON rp.permission_id = p.id

            WHERE u.id = $1
            ${lockPermission === undefined ? "" : "AND p.code = $2 FOR SHARE OF rp, p"}
        `;

        const result = await client.query(query, lockPermission === undefined ? [userId] : [userId, lockPermission]);

        return result.rows.map(row => row.code);
    }
}
