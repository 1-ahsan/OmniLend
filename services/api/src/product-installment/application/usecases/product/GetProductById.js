
export default class GetProductById {

    constructor({ productRepository }) {
        this.productRepository = productRepository;
    }

    async execute( productId, tenantId ) {

        // 1. Validate required information
        if (!productId) {
            throw new Error("Product ID is required.");
        }

        if (!tenantId) {
            throw new Error("Tenant ID is required.");
        }

        // 2. Retrieve product from repository
        const product = await this.productRepository.findById(
            productId,
            tenantId
        );

        // 3. Check whether product exists
        if (!product) {
            throw new Error("Product not found.");
        }

        // 4. Return product
        return product;
    }
}
