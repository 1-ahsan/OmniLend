export default class IUserRepository {

    async create(user) {
        throw new Error("Method 'create()' must be implemented.");
    }

    async findById(userId, tenantId) {
        throw new Error("Method 'findById()' must be implemented.");
    }

    async search(filters) {
        throw new Error("Method 'search()' must be implemented.");
    }

    async softDelete(userId, tenantId) {
        throw new Error("Method 'softDelete()' must be implemented.");
    }

    async authorizedEmployee(actor, employeeId, action, client) { throw new Error("Implement authorizedEmployee"); }
    async accountForEmployee(tenant, employee, client) { throw new Error("Implement accountForEmployee"); }
    async changeLoginRole(tenant, employee, role, email, client) { throw new Error("Implement changeLoginRole"); }
    async linkedAccount(employee, client) { throw new Error("Implement linkedAccount"); }
    async setTemporary(tenantId, userId, hash, hours, client) { throw new Error("Implement setTemporary"); }
    async setStatus(tenantId, userId, status, client) { throw new Error("Implement setStatus"); }
    async invalidateTenantSessions(tenantId, client) {
        throw new Error("Implement invalidateTenantSessions");
    }

    async invalidateSessions(tenantId, employeeId, client) { throw new Error("Implement invalidateSessions"); }
    async ownerIds(tenantId, client) { throw new Error("Implement ownerIds"); }
}
