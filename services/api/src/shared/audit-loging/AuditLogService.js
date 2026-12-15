
export default class AuditLogService {

    constructor({
        createAuditLog,
        getAuditLogById,
        getAuditLogsByTenant
    }) {
        this.createAuditLog = createAuditLog;
        this.getAuditLogById = getAuditLogById;
        this.getAuditLogsByTenant = getAuditLogsByTenant;
    }

    async log(auditLog, client = undefined) {

        return await this.createAuditLog.execute(
            auditLog,
            client
        );
    }

    async getById(id, tenantId, client = undefined) {

        return await this.getAuditLogById.execute(
            id,
            tenantId,
            client
        );
    }

    async getByTenant(tenantId, filters = {}, client = undefined) {

        return await this.getAuditLogsByTenant.execute(
            tenantId,
            filters,
            client
        );
    }
}
