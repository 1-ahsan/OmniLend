
export class IManagerRepository {
    async create(manager, client) {
        throw new Error("Method 'create()' must be implemented.");
    }

    async findById(managerId, tenantId, client) {
        throw new Error("Method 'findById()' must be implemented.");
    }

    async findAllByTenantId(tenantId, client) {
        throw new Error("Method 'findAllByTenantId()' must be implemented.");
    }

    async update(managerId, tenantId, manager, client) {
        throw new Error("Method 'update()' must be implemented.");
    }

    async softDelete(managerId, tenantId, client) {
        throw new Error("Method 'softDelete()' must be implemented.");
    }
}
