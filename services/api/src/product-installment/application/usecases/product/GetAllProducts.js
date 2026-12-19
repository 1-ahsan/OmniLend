
export default class GetAllProducts {

    constructor({ productRepository }) {
        this.productRepository = productRepository;
    }

    async execute({ tenantId, filters = {} }) {

        // Validate tenant
        if (!tenantId) {
            throw new Error("Tenant ID is required.");
        }

        // Retrieve products
        const products = await this.productRepository.getAll(
            tenantId,
            filters
        );

        return products;
    }
}
