
export default class DeleteProduct {
    constructor({ productRepository, auditLogService, unitOfWork }) {
        this.productRepository = productRepository;
        this.auditLogService = auditLogService;
        this.unitOfWork = unitOfWork;
    }

    async execute({ productId, tenantId, userId }) {
        if (!productId) {
            throw new Error("Product ID is required.");
        }

        if (!tenantId) {
            throw new Error("Tenant ID is required.");
        }

        if (!userId) {
            throw new Error("User ID is required.");
        }

        return await this.unitOfWork.execute(async (client) => {

            // Lock product row
            const existingProduct =
                await this.productRepository.findByIdForUpdate(
                    productId,
                    tenantId,
                    client
                );

            if (!existingProduct) {
                throw new Error("Product not found.");
            }

            // Delete product
            const deletedProduct =
                await this.productRepository.delete(
                    productId,
                    tenantId,
                    client
                );

            if (!deletedProduct) {
                throw new Error("Product could not be deleted.");
            }

            // Create audit log within the same transaction
            if (this.auditLogService) {
                await this.auditLogService.log({
                    tenantId,
                    userId,
                    action: "PRODUCT_DELETED",
                    entityType: "PRODUCT",
                    entityId: deletedProduct.id,
                    description: `Product '${deletedProduct.cname}' was deleted.`,
                    metadata: {
                        productName: deletedProduct.cname,
                        company: deletedProduct.company,
                        model: deletedProduct.model
                    }
                }, client);
            }

            return deletedProduct;
        });
    }
}
