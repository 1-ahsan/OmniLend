
export default class IBranchRepository {

    async create(branch, client) {
        throw new Error("Method 'create()' must be implemented");
    }

    async findById(id, tenantId, client) {
        throw new Error("Method 'findById()' must be implemented");
    }

    async findAllByTenantId(tenantId) {
        throw new Error("Method 'findAllByTenantId()' must be implemented");
    }

    async countByTenantId(tenantId, client) {
        throw new Error("Method 'countByTenantId()' must be implemented");
    }
}
