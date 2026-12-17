export default class ActivateTenant {
    constructor(tenantRepository) {
        this.tenantRepository = tenantRepository;
    }

    async execute(id) {
        const tenant = await this.tenantRepository.findById(id);

        if (!tenant) {
            throw new Error("Tenant not found");
        }

        if (String(tenant.status).toLowerCase() !== "suspended") {
            throw new Error("Only suspended tenants can be activated");
        }

        return await this.tenantRepository.activate(id);
    }
}
