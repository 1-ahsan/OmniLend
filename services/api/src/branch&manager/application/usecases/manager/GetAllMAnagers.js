
export class GetAllManagers {

    constructor(managerRepository) {
        this.managerRepository = managerRepository;
    }

    async execute(tenantId) {

        return await this.managerRepository.findAllByTenantId(
            tenantId
        );
    }
}
