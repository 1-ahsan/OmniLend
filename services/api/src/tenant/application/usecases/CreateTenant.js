import Tenant from "../../domain/entiteis/Tenant.js";
import {TenantValidator} from "../validators/TenantValidator.js";

export default class CreateTenant {
    constructor(
        tenantRepository,
        unitOfWork,
        userService
    ) {
        this.tenantRepository = tenantRepository;
        this.unitOfWork = unitOfWork;
        this.userService = userService;
    }

    async execute(data) {

        // Validate input
        const validation = TenantValidator.validateCreateTenant(data);

        console.log(data)

        if (!validation.isValid) {
            throw new Error(JSON.stringify(validation.errors));
        }

        // Check duplicate email
        const existingEmail = await this.tenantRepository.findByEmail(data.email);

        if (existingEmail) {
            throw new Error("A tenant with this email already exists");
        }

        // Check duplicate CNIC
        const existingCnic = await this.tenantRepository.findByCnic(data.ownerCnic);

        if (existingCnic) {
            throw new Error("A tenant with this CNIC already exists");
        }

        const tenant = new Tenant(data);

        // return await this.tenantRepository.create(tenant);

        // Start transaction
        return await this.unitOfWork.execute(async (client) => {

            // Create tenant
            const tenant = await this.tenantRepository.create(
                new Tenant(data),
                client
            );

            // Create owner user account
            await this.userService.createUser({
                tenantId: tenant.id,
                name: data.ownerName,
                email: data.email,
                password: `${tenant.ownerPhone}147`,
                phone: data.ownerPhone,
                cnic: data.ownerCnic,
                roleName: "OWNER"
            }, client);

            return tenant;
        });
    }
}

