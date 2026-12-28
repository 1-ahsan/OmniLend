import { check } from "../../../../../shared/validation/references.js";
import { tenantId, TenantValidator } from "../validators/TenantValidator.js";

export default class UpdateTenant {
    constructor(tenantRepository, unitOfWork, tenantAudit, authorizationService) {
        this.authorizationService = authorizationService;
        this.unitOfWork = unitOfWork;
        this.tenantAudit = tenantAudit;
        this.tenantRepository = tenantRepository;
    }

    async execute(id, data, actor) {
        tenantId(id);

        return this.unitOfWork.execute(async client => {
            const tenant = await this.tenantRepository.lockForMutation(id, client);
            await this.authorizationService.authorizePlatformWrite(actor, "tenant:update", client);

            check(tenant, 404, "Tenant not found");

            const validation = TenantValidator.validateUpdateTenant(data, tenant);
            check(validation.isValid, 400, JSON.stringify(validation.errors));
            const profile = validation.value;
            if (profile.email && profile.email !== tenant.email) {
                check(!await this.tenantRepository.isEmailReserved(profile.email, client, id), 409,
                    "Email is already associated with another tenant");
            }
            if (profile.ownerCnic && profile.ownerCnic !== tenant.ownerCnic) {
                check(!await this.tenantRepository.isCnicReserved(profile.ownerCnic, client, id), 409,
                    "CNIC is already associated with another tenant");
            }

            const updated = await this.tenantRepository.update(id, profile, client);
            check(updated, 404, "Tenant not found");
            await this.tenantAudit.record("tenant.updated", actor, tenant, updated, client);
            return updated;
        });
    }
}
