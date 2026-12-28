import { check } from "../../../../../shared/validation/references.js";
import { tenantId } from "../validators/TenantValidator.js";

export default class ActivateTenant {
    constructor(tenantRepository, unitOfWork, tenantAudit, authorizationService) {
        this.authorizationService = authorizationService;
        this.unitOfWork = unitOfWork;
        this.tenantAudit = tenantAudit;
        this.tenantRepository = tenantRepository;
    }

    async execute(id, actor) {
        tenantId(id);

        return this.unitOfWork.execute(async client => {
            const tenant = await this.tenantRepository.lockForMutation(id, client);
            await this.authorizationService.authorizePlatformWrite(actor, "tenant:activate", client);

            check(tenant, 404, "Tenant not found");

            check(tenant.status === "suspended", 409, "Only suspended tenants can be activated");

            const updated = await this.tenantRepository.activate(id, client);
            check(updated, 409, "Tenant changed during the operation");
            await this.tenantAudit.record("tenant.activated", actor, tenant, updated, client);
            return updated;
        });
    }
}
