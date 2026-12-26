
import IProductRepository from "../../domain/repositories/IProductRepository.js";
import Product from "../../domain/entities/Product.js";

export default class PostgresProductRepository extends IProductRepository {

    constructor(pool) {
        super();
        this.pool = pool;
    }

    // Convert database record into Product entity
    mapToEntity(row) {

        if (!row) return null;

        return new Product({
            id: row.id,
            tenantId: row.tenant_id,
            name: row.name,
            isActive: row.is_active,
            company: row.company,
            model: row.model,
            description: row.description,
            modelAttributes: row.model_attributes,
            createdAt: row.created_at,
            updatedAt: row.updated_at
        });
    }


    // Hold eligibility through commit while allowing concurrent product transactions.
    async lockEligibleTenant(tenantId, client) {
        const result = await client.query(`
            SELECT id FROM tenants WHERE id = $1 AND deleted_at IS NULL
              AND status IN ('active','trial') FOR SHARE`, [tenantId]);
        if (!result.rowCount) {
            throw Object.assign(new Error("Tenant unavailable"), { statusCode: 403 });
        }
    }

    // Create a new product
    async create(product, client = this.pool) {

        const query = `
            INSERT INTO products (
                tenant_id,
                name,
                company,
                model,
                description,
                model_attributes, is_active
            )
            VALUES ($1, $2, $3, $4, $5, $6, $7)
            RETURNING *;
        `;

        const values = [
            product.tenantId,
            product.name,
            product.company,
            product.model,
            product.description,
            JSON.stringify(product.modelAttributes),
            product.isActive
        ];

        const result = await client.query(query, values);

        return this.mapToEntity(result.rows[0]);
    }


    // Find a product by ID within a tenant
    async findById(productId, tenantId, client = this.pool) {

        const query = `
            SELECT *
            FROM products
            WHERE id = $1
              AND tenant_id = $2;
        `;

        const result = await client.query(query, [
            productId,
            tenantId
        ]);

        return this.mapToEntity(result.rows[0]);
    }


    // Get all products belonging to a tenant
    async getAll(tenantId, filters = {}, client = this.pool) {
        const values = [tenantId];
        const predicates = ["tenant_id = $1"];
        if (filters.isActive !== undefined) {
            predicates.push(`is_active = $${values.push(filters.isActive)}`);
        }
        if (filters.search) {
            const escaped = filters.search.replace(/[!%_]/g, "!$&");
            const index = values.push(`%${escaped}%`);
            predicates.push(`(name ILIKE $${index} ESCAPE '!'
                OR company ILIKE $${index} ESCAPE '!'
                OR model ILIKE $${index} ESCAPE '!')`);
        }
        const filtered = `SELECT * FROM products WHERE ${predicates.join(" AND ")}`;
        const order = "ORDER BY created_at DESC, id DESC";
        if (!filters.limit) {
            const { rows } = await client.query(`${filtered} ${order}`, values);
            return { data: rows.map(row => this.mapToEntity(row)), total: rows.length };
        }

        const limit = values.push(filters.limit);
        const offset = values.push((filters.page - 1) * filters.limit);
        // Keep the count row even when the requested page is empty.
        const { rows } = await client.query(`
            WITH filtered AS NOT MATERIALIZED (${filtered})
            SELECT page.*, totals.total
            FROM (SELECT count(*) AS total FROM filtered) totals
            LEFT JOIN (
                SELECT * FROM filtered ${order} LIMIT $${limit} OFFSET $${offset}
            ) page ON TRUE
            ${order}`, values);
        return {
            data: rows.filter(row => row.id).map(row => this.mapToEntity(row)),
            total: Number(rows[0].total)
        };
    }

    async update(productId, tenantId, product, client = this.pool) {

        const query = `
            UPDATE products
            SET
                name = $1,
                company = $2,
                model = $3,
                description = $4,
                model_attributes = $5,
                is_active = $8
            WHERE id = $6
              AND tenant_id = $7
            RETURNING *;
        `;

        const values = [
            product.name,
            product.company,
            product.model,
            product.description,
            JSON.stringify(product.modelAttributes),
            productId,
            tenantId,
            product.isActive
        ];

        const result = await client.query(query, values);

        return this.mapToEntity(result.rows[0]);
    }


    async isUsed(productId, tenantId, client) {
        const { rows } = await client.query(`
            SELECT 1 FROM installment_plans WHERE product_id = $1 AND tenant_id = $2
            UNION ALL SELECT 1 FROM sale_items WHERE product_id = $1 AND tenant_id = $2
            UNION ALL SELECT 1 FROM purchase_items WHERE product_id = $1 AND tenant_id = $2
            UNION ALL SELECT 1 FROM branch_inventory WHERE product_id = $1 AND tenant_id = $2
            UNION ALL SELECT 1 FROM purchase_return_units WHERE product_id = $1 AND tenant_id = $2
            UNION ALL SELECT 1 FROM inventory_units WHERE product_id = $1 AND tenant_id = $2
            UNION ALL SELECT 1 FROM stock_transfer_items WHERE product_id = $1 AND tenant_id = $2
            LIMIT 1`, [productId, tenantId]);
        return rows.length > 0;
    }

    async deactivate(productId, tenantId, client) {
        const { rows } = await client.query(`
            UPDATE products SET is_active = FALSE, updated_at = NOW()
            WHERE id = $1 AND tenant_id = $2 RETURNING *`, [productId, tenantId]);
        return this.mapToEntity(rows[0]);
    }

    // Delete a product
    async delete(productId, tenantId, client = this.pool) {

        const query = `
            DELETE FROM products
            WHERE id = $1
              AND tenant_id = $2
            RETURNING *;
        `;

        try {
            const result = await client.query(query, [productId, tenantId]);
            return this.mapToEntity(result.rows[0]);
        } catch (error) {
            if (error.code === "23503") {
                throw Object.assign(new Error("Product is still in use."), { statusCode: 409 });
            }
            throw error;
        }
    }


    // Find and lock a product row for concurrent operations
    async findByIdForUpdate(productId, tenantId, client) {
        const query = `
            SELECT *
            FROM products
            WHERE id = $1
              AND tenant_id = $2
            FOR UPDATE;
        `;

        const result = await client.query(query, [
            productId,
            tenantId
        ]);

        return this.mapToEntity(result.rows[0]);
    }
}
