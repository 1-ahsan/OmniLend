
export default class IAuditLogRepository {

    async create(auditLog, client) {
        throw new Error(
            'Method create() must be implemented'
        );
    }

    async hasVersionedEvent(criteria, client) {
        throw new Error('Method hasVersionedEvent() must be implemented');
    }

    async findById(id, tenantId, client) {
        throw new Error(
            'Method findById() must be implemented'
        );
    }

    async findByTenant(tenantId, filters, client) {
        throw new Error(
            'Method findByTenant() must be implemented'
        );
    }
}
