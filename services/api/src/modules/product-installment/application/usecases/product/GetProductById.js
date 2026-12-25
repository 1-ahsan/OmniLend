import { fail, validateId } from "./product-validation.js";

export default class GetProductById {

    constructor({ productRepository }) {
        this.productRepository = productRepository;
    }

    async execute( productId, tenantId ) {

        // 1. Validate required information
        validateId(productId);
        if (!tenantId) fail(403, "Tenant account required.");

        // 2. Retrieve product from repository
        const product = await this.productRepository.findById(
            productId,
            tenantId
        );

        // 3. Check whether product exists
        if (!product) {
            fail(404, "Product not found.");
        }

        // 4. Return product
        return product;
    }
}
