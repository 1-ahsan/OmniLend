import {ITenantRepository} from "../../domain/repositories/ITenantRepository.js";

import Tenant from "../../domain/entiteis/Tenant.js";

export class PostgresTenantRepository extends ITenantRepository {

    constructor(pool) {
        super();
        this.pool = pool;
    }

    async writeProfile(query, values, client) {
        try {
            return await client.query(query, values);
        } catch (error) {
            if (error.code === "23505") {
                if (error.constraint === "uq_tenants_email_normalized")
                    throw Object.assign(new Error("Tenant email already reserved"), { statusCode: 409 });
                if (error.constraint === "uq_tenants_cnic_canonical")
                    throw Object.assign(new Error("Tenant CNIC already reserved"), { statusCode: 409 });
            }
            throw error;
        }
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
            packageType: row.package_type?.trim().toUpperCase() ?? null,
            status: row.status,
            suspensionReason: row.suspension_reason,
            suspendedAt: row.suspended_at,
            subscriptionDue: row.subscription_due,
            addonModules: row.addon_modules,
            createdAt: row.created_at,
            updatedAt: row.updated_at
        });
    }

    // CREATE TENANT
    async create(tenant,client = this.pool) {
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

    //         const q = ` SELECT
    //     table_schema,
    //     table_name,
    //     column_name
    // FROM information_schema.columns
    // WHERE table_name = 'tenants'
    // ORDER BY table_schema, ordinal_position; `;

        const values = [
            tenant.businessName,
            tenant.ownerName,
            tenant.ownerPhone,
            tenant.email,
            tenant.ownerCnic,
            tenant.headOfficeAddress,
            tenant.packageType,
            tenant.status || "active",
            tenant.subscriptionDue,
            JSON.stringify(tenant.addonModules || [])
        ];

        // const a = await this.pool.query(q);
        // console.log(a)
        const result = await this.writeProfile(query, values, client);

        return this._mapToEntity(result.rows[0]);
    }

    // FIND TENANT BY ID
    async findById(id) {
        const query = `
            SELECT * FROM tenants
            WHERE id = $1 AND deleted_at IS NULL;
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
    async update(id, tenantData, client) {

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

                const value = property === "addonModules"
                    ? JSON.stringify(tenantData[property])
                    : tenantData[property];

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
            WHERE id = $${index} AND deleted_at IS NULL
            RETURNING *;
        `;

        const result = await this.writeProfile(query, values, client);

        return this._mapToEntity(result.rows[0]);
    }

    async softDelete(id, client) {
        const { rows } = await client.query(`
            UPDATE tenants
            SET deleted_at = clock_timestamp(), updated_at = clock_timestamp()
            WHERE id = $1 AND deleted_at IS NULL AND status = 'suspended'
            RETURNING id, status, deleted_at AS "deletedAt"
        `, [id]);
        return rows[0] ?? null;
    }

    // SUSPEND TENANT
    async suspend(id, reason, client) {
        const query = `
            UPDATE tenants
            SET status = 'suspended',
                suspension_reason = $2,
                suspended_at = NOW(),
                updated_at = NOW()
            WHERE id = $1 AND deleted_at IS NULL
              AND status = 'active'
            RETURNING *;
        `;

        const result = await client.query(query, [id, reason]);

        return this._mapToEntity(result.rows[0]);
    }

    // ACTIVATE TENANT
    async activate(id, client) {
        const query = `
            UPDATE tenants
            SET status = 'active',
                suspension_reason = NULL,
                suspended_at = NULL,
                updated_at = NOW()
            WHERE id = $1 AND deleted_at IS NULL
              AND status = 'suspended'
            RETURNING *;
        `;

        const result = await client.query(query, [id]);

        return this._mapToEntity(result.rows[0]);
    }

    async findPaymentReplay(id, key, client) {
        const { rows } = await client.query(`
            SELECT request_hash AS "requestHash", response_data AS "responseData"
            FROM subscription_payments WHERE tenant_id = $1 AND idempotency_key = $2
        `, [id, key]);
        return rows[0] ?? null;
    }

    async insertPayment(payment, client) {
        const { rows } = await client.query(`
            INSERT INTO subscription_payments
                (tenant_id, actor_user_id, amount, payment_date, previous_due_date, new_due_date,
                 idempotency_key, request_hash, response_data)
            VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id
        `, [payment.tenantId, payment.actorId, payment.amount, payment.paymentDate,
            payment.previousDueDate, payment.newDueDate, payment.key, payment.requestHash, payment.responseData]);
        return rows[0].id;
    }

    // UPDATE SUBSCRIPTION PAYMENT / DUE DATE
    async updatePayment(id, paymentData, client) {

        const query = `
            UPDATE tenants
            SET subscription_due = $1,
                updated_at = NOW()
            WHERE id = $2 AND deleted_at IS NULL
            RETURNING *;
        `;

        const result = await client.query(query, [
            paymentData.newDueDate,
            id
        ]);

        return this._mapToEntity(result.rows[0]);
    }

    async findByEmail(email, client = this.pool){
        const query = `
            SELECT * FROM tenants
            WHERE email = $1 AND deleted_at IS NULL;
        `;

        const result = await client.query(query, [email]);

        return this._mapToEntity(result.rows[0]);
    }

    async findByCnic(cnic, client = this.pool){
        const query = `
            SELECT * FROM tenants
            WHERE owner_cnic = $1 AND deleted_at IS NULL;
        `;

        const result = await client.query(query, [cnic]);

        return this._mapToEntity(result.rows[0]);
    }

    // Current identifiers remain reserved after deletion.
    async isEmailReserved(email, client, excludeId = null) {
        const result = await client.query(`
            SELECT 1 FROM tenants WHERE lower(trim(email)) = lower(trim($1))
              AND id IS DISTINCT FROM $2::uuid LIMIT 1
        `, [email, excludeId]);
        return result.rowCount > 0;
    }

    async isCnicReserved(cnic, client, excludeId = null) {
        const result = await client.query(`
            SELECT 1 FROM tenants WHERE regexp_replace(owner_cnic, '[^0-9]', '', 'g')
              = regexp_replace($1, '[^0-9]', '', 'g')
              AND id IS DISTINCT FROM $2::uuid LIMIT 1
        `, [cnic, excludeId]);
        return result.rowCount > 0;
    }

    async lockForMutation(id, client) {
        const row = await this.findByIdForUpdate(id, client);
        return row?.deleted_at ? null : this._mapToEntity(row);
    }

    async findByIdForUpdate(tenantId, client) {
    const query = `
        SELECT *
        FROM tenants
        WHERE id = $1
        FOR UPDATE;
    `;

    const result = await client.query(query, [tenantId]);

    return result.rows[0] ?? null;
    }

    async getOverview() {
        const query = `
            SELECT
                COUNT(*) AS total_tenants,

                COUNT(*) FILTER (
                    WHERE status = 'active'
                ) AS active_tenants,

                COUNT(*) FILTER (
                    WHERE status = 'suspended'
                ) AS suspended_tenants,

                COUNT(*) FILTER (
                    WHERE status = 'cancelled'
                ) AS cancelled_tenants,

                COUNT(*) FILTER (
                    WHERE created_at >= DATE_TRUNC('month', CURRENT_DATE)
                ) AS new_this_month,

                COUNT(*) FILTER (
                    WHERE status = 'active'
                    AND subscription_due >= CURRENT_DATE
                    AND subscription_due <= CURRENT_DATE + INTERVAL '7 days'
                ) AS expiring_soon,

                COUNT(*) FILTER (
                    WHERE subscription_due < CURRENT_DATE
                    AND status = 'active'
                ) AS expired_subscriptions,

                COALESCE(
                    (
                        SELECT JSON_AGG(
                            JSON_BUILD_OBJECT(
                                'packageType', package_type,
                                'count', package_count
                            )
                        )
                        FROM (
                            SELECT
                                UPPER(TRIM(package_type)) AS package_type,
                                COUNT(*) AS package_count
                            FROM tenants
                            WHERE deleted_at IS NULL
                            GROUP BY UPPER(TRIM(package_type))
                        ) AS packages
                    ),
                    '[]'::json
                ) AS package_distribution

            FROM tenants
            WHERE deleted_at IS NULL;
        `;

        const result = await this.pool.query(query);

        const overview = result.rows[0];

        return {
            totalTenants: Number(overview.total_tenants),
            activeTenants: Number(overview.active_tenants),
            suspendedTenants: Number(overview.suspended_tenants),
            cancelledTenants: Number(overview.cancelled_tenants),
            newThisMonth: Number(overview.new_this_month),
            expiringSoon: Number(overview.expiring_soon),
            expiredSubscriptions: Number(overview.expired_subscriptions),
            packageDistribution: overview.package_distribution.map(pkg => ({
                packageType: pkg.packageType,
                count: Number(pkg.count)
            }))
        };
    }
    // {
    //     "total_tenants": 25,
    //     "active_tenants": 20,
    //     "suspended_tenants": 5,
    //     "recent_tenants": 8
    // }

    
}
