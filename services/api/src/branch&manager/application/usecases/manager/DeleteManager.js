export class DeleteManager {

    constructor(
        managerRepository,
        unitOfWork,
        userService
    ) {
        this.managerRepository = managerRepository;
        this.unitOfWork = unitOfWork;
        this.userService = userService;
    }

    async execute(managerId, tenantId) {

        return await this.unitOfWork.execute(async (client) => {

            const manager = await this.managerRepository.findById(
                managerId,
                tenantId,
                client
            );

            if (!manager) {
                throw new Error("Manager not found.");
            }

            // Permanently delete associated user account.
            await this.userService.permanentlyDeleteUser(
                manager.id,
                tenantId,
                client
            );

            // Permanently delete manager employee record.
            return await this.managerRepository.delete(
                managerId,
                tenantId,
                client
            );
        });
    }
}