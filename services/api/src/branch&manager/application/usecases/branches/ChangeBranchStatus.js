
export default class ChangeBranchStatus {

    constructor(branchRepository) {
        this.branchRepository = branchRepository;
    }

    async execute(branchId, tenantId, status) {

        // Validate status
        const allowedStatuses = ["active", "inactive"];

        console.log(status)
        if (!allowedStatuses.includes(status)) {
            throw new Error("Invalid branch status");
        }

        // Check whether branch exists
        const branch = await this.branchRepository.findById(
            branchId,
            tenantId
        );

        if (!branch) {
            throw new Error("Branch not found");
        }

        // Avoid unnecessary database updates
        if (branch.status === status) {
            return branch;
        }

        // Update branch status
        const updatedBranch = await this.branchRepository.updateStatus(
            branchId,
            tenantId,
            status
        );

        return updatedBranch;
    }
}
