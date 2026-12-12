
export default class IBranchRepository {

    async create(branch, client) {
        throw new Error("Method 'create()' must be implemented");
    }

    async findById(branchId, tenantId, client) {
        throw new Error("Method 'findById()' must be implemented");
    }
    async getAllBranches(tenantId) {
        throw new Error("Method 'findAllByTenantId()' must be implemented");
    }
    // getAllBranches

    async countByTenantId(tenantId, client) {
        throw new Error("Method 'countByTenantId()' must be implemented");
    }

    async update(branchId, tenantId, branch, client) {
        throw new Error("Method 'update()' must be implemented");
    }

    async updateStatus(branchId, tenantId, status, client) {
        throw new Error("Method 'updateStatus()' must be implemented");
    }

    async softDelete(branchId, tenantId, client) {
        throw new Error("Method 'softDelete()' must be implemented");
    }

    async getOverview(tenantId, client) {
        throw new Error("Method 'getOverview()' must be implemented");
    }
}
