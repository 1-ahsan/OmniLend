import ICalendarRepository from "../../domain/repositories/ICalendarRepository.js";
import { check } from "../../domain/entities/Designation.js";

const version = `p.*, p.effective_from::text AS effective_from, p.effective_to::text AS effective_to,
    ARRAY(SELECT day_of_week FROM attendance_policy_working_days
          WHERE tenant_id=p.tenant_id AND attendance_policy_id=p.id ORDER BY day_of_week) AS working_days`;

export default class PostgresCalendarRepository extends ICalendarRepository {
    constructor(pool) {
        super();
        this.pool = pool;
    }

    async businessDate(tenant, instant, client = this.pool) {
        // Switch at midnight in the incoming zone. A westward move can extend the prior day.
        const { rows } = await client.query(`
            WITH moment AS (SELECT COALESCE($2::timestamptz,statement_timestamp()) AS ts),
            starts AS (
                SELECT timezone,effective_from, effective_from::timestamp AT TIME ZONE timezone AS boundary
                FROM attendance_policies WHERE tenant_id=$1
            )
            SELECT LEAST((ts AT TIME ZONE COALESCE(
                (SELECT timezone FROM starts WHERE boundary<=ts ORDER BY effective_from DESC LIMIT 1),
                'Asia/Karachi'))::date,
                (SELECT min(effective_from)-1 FROM starts WHERE boundary>ts))::text AS day
            FROM moment`, [tenant, instant]);
        return rows[0].day;
    }

    async localToday(zone, client = this.pool) {
        const { rows } = await client.query(
            "SELECT (statement_timestamp() AT TIME ZONE $1)::date::text AS day", [zone]);
        return rows[0].day;
    }

    async atLocalTime(date, zone, start, end, grace, client = this.pool) {
        const { rows } = await client.query(`
            SELECT ($1::date + $3::time) AT TIME ZONE $2 AS opening,
                   ($1::date + $4::time) AT TIME ZONE $2 AS closing,
                   (($1::date + $3::time) AT TIME ZONE $2) + $5::int * interval '1 minute' AS cutoff`,
            [date, zone, start, end, grace]);
        return rows[0];
    }

    async policies(tenant, { date, policyId, page = 1, limit = 1 }, client = this.pool) {
        const { rows } = await client.query(`
            SELECT ${version} FROM attendance_policies p
            WHERE p.tenant_id=$1 AND ($2::uuid IS NULL OR p.id=$2)
              AND ($3::date IS NULL OR daterange(p.effective_from,p.effective_to,'[)') @> $3::date)
            ORDER BY p.effective_from DESC LIMIT $4 OFFSET $5`,
            [tenant, policyId, date, limit, (page - 1) * limit]);
        return rows;
    }

    async publish(actor, data, prior, client) {
        const { tenantId, id } = actor;
        if (prior) {
            const result = await client.query(`
                UPDATE attendance_policies SET effective_to=$3 WHERE tenant_id=$1 AND id=$2
                AND effective_to IS NULL AND effective_from<$3`, [tenantId, prior.id, data.effectiveFrom]);
            check(result.rowCount, 409, "Expected a later date and the latest version");
        }
        const { rows } = await client.query(`
            INSERT INTO attendance_policies(tenant_id,created_by,timezone,office_start,office_end,grace_minutes,effective_from)
            VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`, [tenantId, id, data.timezone, data.officeStart,
            data.officeEnd, data.graceMinutes, data.effectiveFrom]);
        const policyId = rows[0].id;
        await client.query(`
            INSERT INTO attendance_policy_working_days(tenant_id,attendance_policy_id,day_of_week)
            SELECT $1,$2,unnest($3::smallint[])`, [tenantId, policyId, data.workingDays]);
        return (await this.policies(tenantId, { policyId }, client))[0];
    }

    async holidays(tenant, { holidayId, from, to, cancelled = false, page = 1, limit = 1 }, client = this.pool) {
        const { rows } = await client.query(`
            SELECT h.*,holiday_date::text AS holiday_date FROM organization_holidays h
            WHERE tenant_id=$1 AND ($2::uuid IS NULL OR id=$2)
              AND ($3::date IS NULL OR holiday_date >= $3) AND ($4::date IS NULL OR holiday_date <= $4)
              AND ($5::boolean OR cancelled_at IS NULL)
            ORDER BY h.holiday_date,h.id LIMIT $6 OFFSET $7`,
            [tenant, holidayId, from, to, cancelled, limit, (page - 1) * limit]);
        return rows;
    }

    async createHoliday(actor, data, client) {
        const { rows } = await client.query(`
            INSERT INTO organization_holidays(tenant_id,created_by,holiday_date,name,description)
            VALUES ($1,$2,$3,$4,$5) RETURNING *,holiday_date::text AS holiday_date`,
            [actor.tenantId, actor.id, data.holidayDate, data.name, data.description]);
        return rows[0];
    }

    async cancel(actor, holidayId, reason, client) {
        const { rows } = await client.query(`
            UPDATE organization_holidays SET cancelled_by=$3,cancellation_reason=$4,cancelled_at=clock_timestamp()
            WHERE tenant_id=$1 AND id=$2 AND cancelled_at IS NULL RETURNING *,holiday_date::text AS holiday_date`,
            [actor.tenantId, holidayId, actor.id, reason]);
        check(rows.length, 409, "Holiday already cancelled");
        return rows[0];
    }

    async recipients(tenant, resource, client) {
        const { rows } = await client.query(`
            SELECT u.id FROM users u JOIN roles r ON r.id=u.role_id
            JOIN role_permissions rp ON rp.role_id=r.id JOIN permissions p ON p.id=rp.permission_id
            JOIN employees e ON e.tenant_id=u.tenant_id AND e.id=u.employee_id
            LEFT JOIN branches b ON b.tenant_id=u.tenant_id AND b.id=e.branch_id
            WHERE u.tenant_id=$1 AND u.status='active' AND u.deleted_at IS NULL
              AND e.employment_status='active' AND p.code=$2
              AND (e.branch_id IS NULL OR (b.status='active' AND b.deleted_at IS NULL))
              AND ((u.account_type='tenant_manager' AND r.name='MANAGER' AND e.role='manager')
                OR (u.account_type='tenant_user' AND r.name='DATA_OPERATOR' AND e.role='operator'))
            ORDER BY u.id FOR SHARE OF u,e,rp`, [tenant, resource + ":view"]);
        return rows.map(row => row.id);
    }
}
