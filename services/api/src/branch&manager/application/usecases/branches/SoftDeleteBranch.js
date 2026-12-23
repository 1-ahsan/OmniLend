
export default class SoftDeleteBranch {

    constructor(branchRepository) {
        this.branchRepository = branchRepository;
    }

    async execute(branchId, tenantId) {

        // Check whether branch exists
        const branch = await this.branchRepository.findById(
            branchId,
            tenantId
        );

        if (!branch) {
            throw new Error("Branch not found");
        }

        // Soft delete branch
        const deletedBranch = await this.branchRepository.softDelete(
            branchId,
            tenantId
        );

        if (!deletedBranch) {
            throw new Error("Unable to delete branch");
        }

        return deletedBranch;
    }
}
