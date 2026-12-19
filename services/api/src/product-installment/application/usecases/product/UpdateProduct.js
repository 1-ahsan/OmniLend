
export default class UpdateProduct {

    constructor({
        productRepository,
        auditLogService
    }) {
        this.productRepository = productRepository;
        this.auditLogService = auditLogService;
    }

    async execute({
        productId,
        tenantId,
        userId,
        productData
    }) {

        // 1. Validate required information
        if (!productId) {
            throw new Error("Product ID is required.");
        }

        if (!tenantId) {
            throw new Error("Tenant ID is required.");
        }

        if (!userId) {
            throw new Error("User ID is required.");
        }

        if (!productData || Object.keys(productData).length === 0) {
            throw new Error("Product update data is required.");
        }

        // 2. Check whether product exists
        const existingProduct = await this.productRepository.findById(
            productId,
            tenantId
        );

        if (!existingProduct) {
            throw new Error("Product not found.");
        }

        // 3. Prepare updated product data
        const updatedData = {
            cname: productData.cname ?? existingProduct.cname,
            company: productData.company ?? existingProduct.company,
            model: productData.model ?? existingProduct.model,
            description: productData.description ?? existingProduct.description,
            isActive: productData.isActive ?? existingProduct.isActive,
            modelAttributes: productData.modelAttributes !== undefined
                ? typeof productData.modelAttributes === "string"
                    ? JSON.parse(productData.modelAttributes)
                    : productData.modelAttributes
                : existingProduct.modelAttributes
        };

        // 4. Validate product name
        if (
            typeof updatedData.cname !== "string" ||
            !updatedData.cname.trim()
        ) {
            throw new Error("Product name is required.");
        }

        // 5. Validate model attributes
        if (
            typeof updatedData.modelAttributes !== "object" ||
            updatedData.modelAttributes === null ||
            Array.isArray(updatedData.modelAttributes)
        ) {
            throw new Error("Model attributes must be a valid JSON object.");
        }

        // 6. Update product
        const updatedProduct = await this.productRepository.update(
            productId,
            tenantId,
            updatedData
        );

        // 7. Record audit log
        if (this.auditLogService) {

            await this.auditLogService.log({
                tenantId,
                userId,
                action: "PRODUCT_UPDATED",
                entityType: "PRODUCT",
                entityId: updatedProduct.id,
                description: `Product '${updatedProduct.cname}' was updated.`,
                metadata: {
                    previousData: {
                        cname: existingProduct.name,
                        company: existingProduct.company,
                        model: existingProduct.model,
                        description: existingProduct.description,
                        isActive: existingProduct.isActive,
                        modelAttributes: existingProduct.modelAttributes
                    },
                    updatedData
                }
            });
        }

        return updatedProduct;
    }
}
