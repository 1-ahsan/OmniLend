import { check } from "../../../../../shared/validation/references.js";

export default class SearchByCnic{
    constructor(repository){
        this.tenantRepository = repository;
    }

    async execute(id){
        const tenant = await this.tenantRepository.findByCnic(id)

        check(tenant, 404, "Tenant not found");

        return tenant;
    }
}