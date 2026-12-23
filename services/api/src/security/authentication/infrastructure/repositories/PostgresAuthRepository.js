import { pool } from "../../../../config/database.js";
import { User } from "../../domain/entities/User.js";

const context = `
    FROM users u JOIN roles r ON r.id=u.role_id
    LEFT JOIN tenants t ON t.id=u.tenant_id
    LEFT JOIN employees e ON e.id=u.employee_id AND e.tenant_id=u.tenant_id
    LEFT JOIN employee_designations d ON d.id=e.designation_id AND d.tenant_id=e.tenant_id
    LEFT JOIN branches b ON b.id=e.branch_id AND b.tenant_id=e.tenant_id
    WHERE u.status='active' AND u.deleted_at IS NULL
      AND (NOT u.must_change_password OR u.temporary_password_expires_at > clock_timestamp())
      AND (
        (u.account_type='platform_admin' AND u.tenant_id IS NULL AND r.name='SUPER_ADMIN')
        OR (t.status IN ('active','trial') AND t.deleted_at IS NULL AND (
            (u.account_type='tenant_owner' AND r.name='OWNER' AND u.employee_id IS NULL)
            OR (e.employment_status='active' AND d.is_system AND d.is_login_eligible AND d.is_active
                AND NOT EXISTS (SELECT FROM employee_transfers x WHERE x.tenant_id=e.tenant_id
                    AND x.employee_id=e.id AND x.status='pending' AND x.effective_at<=clock_timestamp())
                AND (e.branch_id IS NULL OR (b.status='active' AND b.deleted_at IS NULL))
                AND ((e.role='manager' AND d.system_code='BRANCH_MANAGER' AND u.account_type='tenant_manager' AND r.name='MANAGER')
                  OR (e.role='operator' AND d.system_code='DATA_OPERATOR' AND e.branch_id IS NOT NULL AND u.account_type='tenant_user'
                      AND r.name='DATA_OPERATOR')))
        ))
      )`;

export { context as authenticationContext };

export class PostgresAuthRepository {
    async findByEmail(email) {
        const { rows } = await pool.query(`
            SELECT u.*,e.name AS full_name,d.name AS designation,e.branch_id,r.name AS role ${context}
            AND lower(u.email)=lower($1) LIMIT 1`, [email]);
        return rows[0] ? new User(rows[0]) : null;
    }

    async selfProfile(actor) {
        const { rows } = await pool.query(`
            SELECT e.name AS "fullName", e.email, e.phone, e.cnic, d.name AS designation,
                to_char(e.joining_date, 'YYYY-MM-DD') AS "joiningDate",
                CASE WHEN b.id IS NOT NULL THEN json_build_object(
                    'id', b.id, 'name', b.branch_name, 'code', b.code
                ) END AS branch,
                e.salary::text AS salary, e.bonus::text AS bonus
            ${context}
            AND u.id=$1 AND u.tenant_id=$2 AND e.id=$3 AND u.token_version=$4
            AND u.account_type=$5 AND NOT u.must_change_password`,
            [actor.id, actor.tenantId, actor.employeeId, actor.token_version, actor.accountType]);
        return rows[0] ?? null;
    }

    async session(claims, client = pool, forPassword = false) {
        const { rows } = await client.query(`
            SELECT u.id,u.tenant_id,u.employee_id,u.email,u.account_type,u.status,u.token_version,
                e.name AS full_name,d.name AS designation,
                u.must_change_password,e.branch_id,r.name AS role ${forPassword ? ",u.password_hash" : ""}
            ${context} AND u.id=$1 AND u.tenant_id IS NOT DISTINCT FROM $2::uuid
            AND u.account_type=$3 AND u.token_version=$4
            ${forPassword ? "FOR UPDATE OF u" : ""}`,
            [claims.id, claims.tenantId, claims.accountType, claims.token_version]);
        return rows[0] ? new User(rows[0]) : null;
    }

    async updateLastLogin(userId, version) {
        const result = await pool.query(`
            UPDATE users SET last_login_at=clock_timestamp(),updated_at=clock_timestamp()
            WHERE id=$1 AND token_version=$2 AND status='active' AND deleted_at IS NULL
            AND (NOT must_change_password OR temporary_password_expires_at>clock_timestamp())`, [userId, version]);
        return result.rowCount === 1;
    }

    async changePassword(user, hash, client) {
        const { rows } = await client.query(`
            UPDATE users SET password_hash=$1, must_change_password=false, temporary_password_expires_at=NULL,
                password_changed_at=clock_timestamp(),updated_at=clock_timestamp()
            WHERE id=$2 AND tenant_id IS NOT DISTINCT FROM $3::uuid AND token_version=$4
              AND (NOT must_change_password OR temporary_password_expires_at>clock_timestamp())
            RETURNING token_version`, [hash,user.id,user.tenantId,user.tokenVersion]);
        return rows[0]?.token_version;
    }
}
