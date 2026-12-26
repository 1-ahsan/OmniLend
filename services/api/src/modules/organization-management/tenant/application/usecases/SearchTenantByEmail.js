import { check } from "../../../../../shared/validation/references.js";

export default class SearchByEmail{
    constructor(repository){
        this.tenantRepository = repository;
    }

    async execute(mail){
        const tenant = await this.tenantRepository.findByEmail(mail)

        check(tenant, 404, "Tenant not found");

        return tenant;
    }
}