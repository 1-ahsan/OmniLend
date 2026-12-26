
export default class IProductRepository {

    async lockEligibleTenant(tenantId, client) {
        throw new Error("Method 'lockEligibleTenant()' must be implemented.");
    }

    async create(product, client) {
        throw new Error("Method 'create()' must be implemented.");
    }

    async findById(productId, tenantId, client) {
        throw new Error("Method 'findById()' must be implemented.");
    }

    // Return { data, total } with total measured before pagination.
    async getAll(tenantId, filters, client) {
        throw new Error("Method 'getAll()' must be implemented.");
    }

    async update(productId, tenantId, product, client) {
        throw new Error("Method 'update()' must be implemented.");
    }

    async isUsed(productId, tenantId, client) {
        throw new Error("Method 'isUsed()' must be implemented.");
    }

    async deactivate(productId, tenantId, client) {
        throw new Error("Method 'deactivate()' must be implemented.");
    }

    async delete(productId, tenantId, client) {
        throw new Error("Method 'delete()' must be implemented.");
    }

    async findByIdForUpdate(productId, tenantId, client) {
        throw new Error("Method 'findByIdForUpdate()' must be implemented.");
    }
}
