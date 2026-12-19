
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

            const deactivated = await this.productRepository.isUsed(productId, tenantId, client);
            const product = deactivated
                ? await this.productRepository.deactivate(productId, tenantId, client)
                : await this.productRepository.delete(productId, tenantId, client);

            await this.auditLogService.log({
                tenantId, userId,
                action: deactivated ? "PRODUCT_DEACTIVATED" : "PRODUCT_DELETED",
                entityType: "PRODUCT",
                entityId: product.id,
                oldValues: existingProduct,
                newValues: deactivated ? product : null,
                metadata: { productName: product.name, important: true }
            }, client);
            return { product, deactivated };
        });
    }
}
