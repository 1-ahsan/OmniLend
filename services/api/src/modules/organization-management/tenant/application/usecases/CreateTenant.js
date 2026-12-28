import { check } from "../../../../../shared/validation/references.js";
import Tenant from "../../domain/entiteis/Tenant.js";
import {TenantValidator} from "../validators/TenantValidator.js";

export default class CreateTenant {
    constructor(
        tenantRepository,
        unitOfWork,
        userService,
        tenantAudit,
        authorizationService
    ) {
        this.tenantRepository = tenantRepository;
        this.unitOfWork = unitOfWork;
        this.userService = userService;
        this.tenantAudit = tenantAudit;
        this.authorizationService = authorizationService;
    }

    async execute(data, actor) {
        if (actor?.accountType !== "platform_admin") {
            throw Object.assign(new Error("Platform access required"), { statusCode: 403 });
        }

        // Validate input
        const validation = TenantValidator.validateCreateTenant(data);
        check(validation.isValid, 400, JSON.stringify(validation.errors));

        return this.unitOfWork.execute(async client => {
            await this.authorizationService.authorizePlatformWrite(actor, "tenant:create", client);
            const existingEmail = await this.tenantRepository.isEmailReserved(data.email, client);
            check(!existingEmail, 409, "A tenant with this email already exists");
            const existingCnic = await this.tenantRepository.isCnicReserved(data.ownerCnic, client);
            check(!existingCnic, 409, "A tenant with this CNIC already exists");

            // Create tenant
            const tenant = await this.tenantRepository.create(
                new Tenant(validation.value),
                client
            );

            await this.tenantAudit.record("tenant.created", actor, null, tenant, client);
            const credentials = await this.userService.createUser({
                tenantId: tenant.id, email: tenant.email, roleName: "OWNER"
            }, client, actor);
            return { ...tenant, ...credentials };
        });
    }
}
