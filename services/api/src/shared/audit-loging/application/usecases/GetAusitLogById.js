
export default class GetAuditLogById {

    constructor(auditLogRepository) {
        this.auditLogRepository = auditLogRepository;
    }

    async execute(id, tenantId, client = undefined) {

        if (!id || !tenantId) {
            throw new Error(
                'Audit log ID and tenant ID are required'
            );
        }

        return await this.auditLogRepository.findById(
            id,
            tenantId,
            client
        );
    }
}
