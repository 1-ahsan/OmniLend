export default class GetBranchById {

    constructor(branchRepository) {
        this.branchRepository = branchRepository;
    }

    async execute(branchId, tenantId) {

        const branch = await this.branchRepository.findById(
            branchId,
            tenantId
        );

        if (!branch) {
            throw new Error("Branch not found");
        }

        return branch;
    }
}