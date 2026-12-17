import { ITenantRepository } from "../../domain/repositories/ITenantRepository.js";
import Tenant from "../../domain/entiteis/Tenant.js";

export class PostgresTenantRepository extends ITenantRepository {
    constructor(pool) {
        super();
        this.pool = pool;
    }

    // Convert PostgreSQL column names into Tenant entity properties
    _mapToEntity(row) {
        if (!row) return null;

        return new Tenant({
            id: row.id,
            businessName: row.business_name,
            ownerName: row.owner_name,
            ownerPhone: row.owner_phone,
            email: row.email,
            ownerCnic: row.owner_cnic,
            headOfficeAddress: row.head_office_address,
            packageType: row.package_type,
            status: row.status,
            subscriptionDue: row.subscription_due,
            addonModules: Array.isArray(row.addon_modules) ? row.addon_modules : [],
            suspensionReason: row.suspension_reason ?? null,
            suspendedAt: row.suspended_at ?? null,
            deletedAt: row.deleted_at ?? null,
            createdAt: row.created_at,
            updatedAt: row.updated_at
        });
    }

    // CREATE TENANT
    async create(tenant) {
        const query = `
            INSERT INTO tenants (
                business_name,
                owner_name,
                owner_phone,
                email,
                owner_cnic,
                head_office_address,
                package_type,
                status,
                subscription_due,
                addon_modules
            )
            VALUES (
                $1, $2, $3, $4, $5,
                $6, $7, $8, $9, $10
            )
            RETURNING *;
        `;

        const values = [
            tenant.businessName.trim(),
            tenant.ownerName.trim(),
            tenant.ownerPhone.trim(),
            tenant.email.trim().toLowerCase(),
            tenant.ownerCnic.trim(),
            tenant.headOfficeAddress.trim(),
            tenant.packageType.toUpperCase(),
            (tenant.status || "active").toLowerCase(),
            tenant.subscriptionDue,
            JSON.stringify(tenant.addonModules || [])
        ];

        const result = await this.pool.query(query, values);
        return this._mapToEntity(result.rows[0]);
    }

    // FIND TENANT BY ID
    async findById(id) {
        const query = `
            SELECT * FROM tenants
            WHERE id = $1
              AND deleted_at IS NULL;
        `;

        const result = await this.pool.query(query, [id]);
        return this._mapToEntity(result.rows[0]);
    }

    // FIND ALL TENANTS
    async findAll() {
        const query = `
            SELECT * FROM tenants
            WHERE deleted_at IS NULL
            ORDER BY created_at DESC;
        `;

        const result = await this.pool.query(query);
        return result.rows.map(row => this._mapToEntity(row));
    }

    // UPDATE TENANT INFORMATION
    async update(id, tenantData) {
        const allowedFields = {
            businessName: "business_name",
            ownerName: "owner_name",
            ownerPhone: "owner_phone",
            email: "email",
            ownerCnic: "owner_cnic",
            headOfficeAddress: "head_office_address",
            packageType: "package_type",
            addonModules: "addon_modules"
        };

        const updates = [];
        const values = [];
        let index = 1;

        for (const [property, column] of Object.entries(allowedFields)) {
            if (tenantData[property] !== undefined) {
                updates.push(`${column} = $${index}`);

                let value = tenantData[property];
                if (property === "addonModules") {
                    value = JSON.stringify(value);
                } else if (property === "packageType") {
                    value = String(value).toUpperCase();
                } else if (property === "email") {
                    value = String(value).trim().toLowerCase();
                }

                values.push(value);
                index++;
            }
        }

        if (updates.length === 0) {
            throw new Error("No valid fields provided for update");
        }

        updates.push("updated_at = NOW()");
        values.push(id);

        const query = `
            UPDATE tenants
            SET ${updates.join(", ")}
            WHERE id = $${index}
              AND deleted_at IS NULL
            RETURNING *;
        `;

        const result = await this.pool.query(query, values);
        return this._mapToEntity(result.rows[0]);
    }

    // SOFT DELETE TENANT
    async softDelete(id) {
        const query = `
            UPDATE tenants
            SET deleted_at = NOW(),
                updated_at = NOW()
            WHERE id = $1
              AND deleted_at IS NULL
            RETURNING *;
        `;

        const result = await this.pool.query(query, [id]);
        return this._mapToEntity(result.rows[0]);
    }

    // SUSPEND TENANT
    async suspend(id, reason) {
        const query = `
            UPDATE tenants
            SET status = 'suspended',
                suspension_reason = $2,
                suspended_at = NOW(),
                updated_at = NOW()
            WHERE id = $1
              AND LOWER(status) = 'active'
              AND deleted_at IS NULL
            RETURNING *;
        `;

        const result = await this.pool.query(query, [id, reason]);
        return this._mapToEntity(result.rows[0]);
    }

    // ACTIVATE TENANT
    async activate(id) {
        const query = `
            UPDATE tenants
            SET status = 'active',
                suspension_reason = NULL,
                suspended_at = NULL,
                updated_at = NOW()
            WHERE id = $1
              AND LOWER(status) = 'suspended'
              AND deleted_at IS NULL
            RETURNING *;
        `;

        const result = await this.pool.query(query, [id]);
        return this._mapToEntity(result.rows[0]);
    }

    // UPDATE SUBSCRIPTION PAYMENT / DUE DATE
    async updatePayment(id, paymentData) {
        const query = `
            UPDATE tenants
            SET subscription_due = $1,
                updated_at = NOW()
            WHERE id = $2
              AND deleted_at IS NULL
            RETURNING *;
        `;

        const result = await this.pool.query(query, [
            paymentData.newDueDate,
            id
        ]);

        return this._mapToEntity(result.rows[0]);
    }

    async findByEmail(email) {
        const query = `
            SELECT * FROM tenants
            WHERE LOWER(email) = LOWER($1)
              AND deleted_at IS NULL
            LIMIT 1;
        `;

        const result = await this.pool.query(query, [email]);
        return this._mapToEntity(result.rows[0]);
    }

    async findByCnic(cnic) {
        const query = `
            SELECT * FROM tenants
            WHERE owner_cnic = $1
              AND deleted_at IS NULL
            LIMIT 1;
        `;

        const result = await this.pool.query(query, [cnic]);
        return this._mapToEntity(result.rows[0]);
    }
}
