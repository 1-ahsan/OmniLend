export default class GetTenantOverview {
    constructor(repository) {
        this.tenantRepository = repository;
    }

    async execute() {
        const overview = await this.tenantRepository.getOverview();

        if (!overview) {
            throw new Error("Unable to fetch tenant overview");
        }

        return overview;
    }
}