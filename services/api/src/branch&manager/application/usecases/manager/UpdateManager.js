
export class UpdateManager {

    constructor(managerRepository) {
        this.managerRepository = managerRepository;
    }

    async execute(managerId, tenantId, managerData) {

        const existingManager = await this.managerRepository.findById(
            managerId,
            tenantId
        );

        if (!existingManager) {
            throw new Error("Manager not found.");
        }

        const updatedManager = await this.managerRepository.update(
            managerId,
            tenantId,
            {
                branchId: managerData.branchId ?? existingManager.branch_id,
                name: managerData.name ?? existingManager.name,
                phone: managerData.phone ?? existingManager.phone,
                cnic: managerData.cnic ?? existingManager.cnic,
                salary: managerData.salary ?? existingManager.salary,
                bonus: managerData.bonus ?? existingManager.bonus,
                employmentStatus: managerData.employmentStatus ?? existingManager.employment_status,
                joiningDate: managerData.joiningDate ?? existingManager.joining_date
            }
        );

        return updatedManager;
    }
}
