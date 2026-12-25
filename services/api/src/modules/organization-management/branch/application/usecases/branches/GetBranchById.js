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
            throw Object.assign(new Error("Branch not found"), { statusCode: 404 });
        }

        return branch;
    }
}