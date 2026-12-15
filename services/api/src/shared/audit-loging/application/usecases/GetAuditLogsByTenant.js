
export default class GetAuditLogsByTenant {

    constructor(auditLogRepository) {
        this.auditLogRepository = auditLogRepository;
    }

    async execute(tenantId, filters = {}, client = undefined) {

        if (!tenantId) {
            throw new Error('Tenant ID is required');
        }

        return await this.auditLogRepository.findByTenant(
            tenantId,
            filters,
            client
        );
    }
}
