import { check } from "../../../../../shared/validation/references.js";
import { tenantId } from "../validators/TenantValidator.js";

export default class SoftDeleteTenant {
    constructor(tenantRepository, unitOfWork, userService, tenantAudit, authorizationService) {
        this.authorizationService = authorizationService;
        this.tenantRepository = tenantRepository;
        this.unitOfWork = unitOfWork;
        this.userService = userService;
        this.tenantAudit = tenantAudit;
    }

    async execute(id, actor) {
        tenantId(id);
        return this.unitOfWork.execute(async client => {
            const tenant = await this.tenantRepository.lockForMutation(id, client);
            await this.authorizationService.authorizePlatformWrite(actor, "tenant:delete", client);
            check(tenant, 404, "Tenant not found");
            check(tenant.status === "suspended", 409, "Only suspended tenants can be deleted");

            const deleted = await this.tenantRepository.softDelete(id, client);
            check(deleted, 404, "Tenant not found");
            const revokedAccountCount = await this.userService.invalidateTenantSessions(actor, deleted.id, client);
            await this.tenantAudit.record("tenant.deleted", actor, tenant, deleted, client, { revokedAccountCount });
        });
    }
}
