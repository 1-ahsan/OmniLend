import { authenticationContext } from "../../../../system-foundations/authentication/infrastructure/authenticationContext.js";
import { IVendorRepository } from "../domain/IVendorRepository.js";

const columns = {
    name: "name", contactPerson: "contact_person", phone: "contact", address: "location",
    alternatePhone: "alternate_phone", email: "email", city: "city", cnicNtn: "cnic_ntn",
    notes: "notes", isActive: "is_active"
};
const projection = `id, tenant_id AS "tenantId", vendor_code AS "vendorCode",
    created_by AS "createdBy", created_at AS "createdAt", updated_at AS "updatedAt",
    ${Object.entries(columns).map(([key, column]) => column + ' AS "' + key + '"').join(", ")}`;

class PostgresVendorRepository extends IVendorRepository {
    constructor(pool) {
        super();
        this.pool = pool;
    }

    async allowed(actor, permission, client = this.pool) {
        const result = await client.query(`SELECT 1 ${authenticationContext}
            AND u.id=$1 AND u.tenant_id=$2 AND r.name=$3 AND NOT u.must_change_password
            AND e.branch_id IS NOT DISTINCT FROM $4::uuid
            AND EXISTS (SELECT FROM role_permissions rp JOIN permissions p ON p.id=rp.permission_id
                WHERE rp.role_id=r.id AND p.code=$5)`,
            [actor.id, actor.tenantId, actor.role, actor.branchId ?? null, permission]);
        return result.rowCount === 1;
    }

    async create(actor, data, client) {
        const keys = Object.keys(data);
        const result = await client.query(`
            INSERT INTO vendors (tenant_id, created_by, ${keys.map(key => columns[key]).join(", ")})
            VALUES ($1, $2, ${keys.map((_, i) => "$" + (i + 3)).join(", ")})
            RETURNING ${projection}`, [actor.tenantId, actor.id, ...Object.values(data)]);
        return result.rows[0];
    }

    async find(tenantId, id, client = this.pool, lock = "") {
        const result = await client.query(`
            SELECT ${projection} FROM vendors WHERE tenant_id=$1 AND id=$2
            ${lock === "update" ? "FOR UPDATE" : lock === "share" ? "FOR SHARE" : ""}`, [tenantId, id]);
        return result.rows[0];
    }

    async update(tenantId, id, changes, client) {
        const assignments = Object.keys(changes).map((key, i) => columns[key] + "=$" + (i + 3));
        const result = await client.query(`
            UPDATE vendors SET ${assignments.join(", ")}
            WHERE tenant_id=$1 AND id=$2 RETURNING ${projection}`,
            [tenantId, id, ...Object.values(changes)]);
        return result.rows[0];
    }

    async search(tenantId, { q, active, page, limit }) {
        const term = "%" + q.replace(/[!%_]/g, "!$&") + "%";
        const result = await this.pool.query(`
            WITH matches AS (
                SELECT ${projection} FROM vendors
                WHERE tenant_id=$1 AND ($2::boolean IS NULL OR is_active=$2)
                AND (name ILIKE $3 ESCAPE '!' OR vendor_code ILIKE $3 ESCAPE '!'
                    OR contact_person ILIKE $3 ESCAPE '!' OR contact ILIKE $3 ESCAPE '!'
                    OR alternate_phone ILIKE $3 ESCAPE '!')
            ), items AS (
                SELECT * FROM matches ORDER BY name, id LIMIT $4 OFFSET $5
            )
            SELECT (SELECT count(*)::int FROM matches) AS total,
                coalesce(json_agg(items ORDER BY name, id), '[]') AS data FROM items`,
            [tenantId, active, term, limit, (page - 1) * limit]);
        return result.rows[0];
    }
}

export function createPostgresVendorRepository(pool) {
    return new PostgresVendorRepository(pool);
}
