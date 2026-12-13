
export class GetManagerById {

    constructor(managerRepository) {
        this.managerRepository = managerRepository;
    }

    async execute(managerId, tenantId) {

        const manager = await this.managerRepository.findById(
            managerId,
            tenantId
        );

        if (!manager) {
            throw new Error("Manager not found.");
        }

        return manager;
    }
}
