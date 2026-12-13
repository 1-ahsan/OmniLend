export default class UpdateBranch {

    constructor(branchRepository) {
        this.branchRepository = branchRepository;
    }

    async execute(branchId, tenantId, branchData) {

        // Check whether branch exists
        const existingBranch = await this.branchRepository.findById(
            branchId,
            tenantId
        );

        if (!existingBranch) {
            throw new Error("Branch not found");
        }
        console.log("branchData")
        console.log(branchData)

        // Update branch
        const updatedBranch = await this.branchRepository.update(
            branchId,
            tenantId,
            branchData
        );

        return updatedBranch;
    }
}