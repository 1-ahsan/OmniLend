export class TenantService {
    constructor(tenantRepository) {
        this.tenantRepository = tenantRepository;
    }

    async getTenantDetails(tenantId) {
        return await this.tenantRepository.findById(tenantId);
    }
}