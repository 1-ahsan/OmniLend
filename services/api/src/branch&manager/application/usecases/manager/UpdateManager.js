
export class UpdateManager {

    constructor(managerRepository, unitOfWork, policies) {
        this.managerRepository = managerRepository;
        this.unitOfWork = unitOfWork;
        this.policies = policies;
    }

    async execute(managerId, user, managerData) {
        return this.unitOfWork.execute(async client => {
            const tenantId = user.tenantId;
            await this.policies.authorizeManagerWrite(user, "update", client);

            const existingManager = await this.managerRepository.findById(
                managerId,
                tenantId,
                client
            );

            if (!existingManager) {
                throw new Error("Manager not found.");
            }

            const changes = {
                branchId: managerData.branchId ?? existingManager.branch_id,
                name: managerData.name ?? existingManager.name,
                phone: managerData.phone ?? existingManager.phone,
                cnic: managerData.cnic ?? existingManager.cnic,
                salary: managerData.salary ?? existingManager.salary,
                bonus: managerData.bonus ?? existingManager.bonus,
                employmentStatus: managerData.employmentStatus ?? existingManager.employment_status,
                joiningDate: managerData.joiningDate ?? existingManager.joining_date
            };

            if (changes.employmentStatus === "active") {
                await this.policies.validateManagerCapacity(tenantId, changes.branchId, managerId, client);
            } else if (changes.branchId && changes.branchId !== existingManager.branch_id) {
                await this.policies.getApplicableManagerLimit(tenantId, changes.branchId, client);
            }
            await this.policies.validateManagerSalary(tenantId, changes.salary, existingManager.salary, client);
            return this.managerRepository.update(managerId, tenantId, changes, client);
        });
    }
}
