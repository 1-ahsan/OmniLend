export default class GetAllTenants {
    constructor(repository) {
        this.tenantRepository = repository;
    }

    async execute() {
        return await this.tenantRepository.findAll();
    }
}
