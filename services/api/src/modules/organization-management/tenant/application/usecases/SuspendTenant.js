import { check } from "../../../../../shared/validation/references.js";
import { tenantId } from "../validators/TenantValidator.js";

export default class SuspendTenant {
    constructor(tenantRepository, unitOfWork, tenantAudit, authorizationService) {
        this.authorizationService = authorizationService;
        this.unitOfWork = unitOfWork;
        this.tenantAudit = tenantAudit;
        this.tenantRepository = tenantRepository;
    }

    async execute(id, reason, actor) {
        tenantId(id);

        check(typeof reason === "string" && !reason.includes("\0") && reason.trim().length >= 3, 400, "A valid suspension reason is required");

        return this.unitOfWork.execute(async client => {
            const tenant = await this.tenantRepository.lockForMutation(id, client);
            await this.authorizationService.authorizePlatformWrite(actor, "tenant:suspend", client);

            check(tenant, 404, "Tenant not found");

            check(tenant.status === "active", 409, "Only active tenants can be suspended");

            const updated = await this.tenantRepository.suspend(id, reason.trim(), client);
            check(updated, 409, "Tenant changed during the operation");
            await this.tenantAudit.record("tenant.suspended", actor, tenant, updated, client);
            return updated;
        });
    }
}
