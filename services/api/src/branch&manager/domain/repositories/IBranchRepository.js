
export default class IBranchRepository {

    async lockBranch(branchId, tenantId, client) {
        throw new Error("Method 'lockBranch()' must be implemented");
    }

    async hasPendingPayments(branchId, tenantId, client) {
        throw new Error("Method 'hasPendingPayments()' must be implemented");
    }

    async hasPendingPurchases(branchId, tenantId, client) {
        throw new Error("Not implemented");
    }

    async hasObligations(branchId, tenantId, client) {
        throw new Error("Method 'hasObligations()' must be implemented");
    }

    async codeExists(tenantId, code, client) {
        throw new Error("Method 'codeExists()' must be implemented");
    }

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

    async discardBranchDrafts(branchId, tenantId, client) {
        throw new Error("Implement discardBranchDrafts");
    }

    async softDelete(branchId, tenantId, client) {
        throw new Error("Method 'softDelete()' must be implemented");
    }

    async getOverview(tenantId, client) {
        throw new Error("Method 'getOverview()' must be implemented");
    }
}
