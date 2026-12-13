export default class GetBranchOverview {

    constructor(branchRepository) {
        this.branchRepository = branchRepository;
    }

    async execute(tenantId) {

        const overview = await this.branchRepository.getOverview(
            tenantId
        );

        return overview;
    }
}