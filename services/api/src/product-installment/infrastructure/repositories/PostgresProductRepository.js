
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


    // Create a new product
    async create(product, client = this.pool) {

        const query = `
            INSERT INTO products (
                tenant_id,
                name,
                company,
                model,
                description,
                model_attributes
            )
            VALUES ($1, $2, $3, $4, $5, $6)
            RETURNING *;
        `;

        const values = [
            product.tenantId,
            product.name,
            product.company,
            product.model,
            product.description,
            JSON.stringify(product.modelAttributes)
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

        let query = `
            SELECT *
            FROM products
            WHERE tenant_id = $1
        `;

        const values = [tenantId];

        if (filters.isActive !== undefined) {
            values.push(filters.isActive);

            query += ` AND id_active = $${values.length}`;
        }

        if (filters.search) {
            values.push(`%${filters.search}%`);

            query += `
                AND (
                    cname ILIKE $${values.length}
                    OR company ILIKE $${values.length}
                    OR model ILIKE $${values.length}
                )
            `;
        }

        query += ` ORDER BY created_at DESC;`;

        const result = await client.query(query, values);

        return result.rows.map(row => this.mapToEntity(row));
    }


    // Update an existing product
    async update(productId, tenantId, product, client = this.pool) {

        const query = `
            UPDATE products
            SET
                name = $1,
                company = $2,
                model = $3,
                description = $4,
                model_attributes = $5
            WHERE id = $6
              AND tenant_id = $7
            RETURNING *;
        `;

        const values = [
            product.cname,
            product.company,
            product.model,
            product.description,
            JSON.stringify(product.modelAttributes),
            productId,
            tenantId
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

        const result = await client.query(query, [
            productId,
            tenantId
        ]);

        return this.mapToEntity(result.rows[0]);
    }


    // Find and lock a product row for concurrent operations
    async findByIdForUpdate(productId, tenantId, client = this.pool) {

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
