import { check } from "../../../../../shared/validation/references.js";
import { tenantId } from "../validators/TenantValidator.js";

export default class SearchById{
    constructor(repository){
        this.tenantRepository = repository;
    }

    async execute(id){
        tenantId(id);
        const tenant = await this.tenantRepository.findById(id)

        check(tenant, 404, "Tenant not found");

        return tenant;
    }
}