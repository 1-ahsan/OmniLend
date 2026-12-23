export default class GetAllBranches {
    constructor(branchRepository) {
        this.branchRepository = branchRepository;
    }

    async execute(tenantId) {
        return await this.branchRepository.getAll(tenantId);
    }
}