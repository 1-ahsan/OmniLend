import { fail, validateId } from "./product-validation.js";

export default class DeleteProduct {
    constructor({ authorizationService, productRepository, auditLogService, unitOfWork }) {
        this.authorizationService = authorizationService;
        this.productRepository = productRepository;
        this.auditLogService = auditLogService;
        this.unitOfWork = unitOfWork;
    }

    async execute({ productId, actor }) {
        const { tenantId, id: userId } = actor;
        validateId(productId);
        if (!tenantId || !userId) fail(403, "Tenant account required.");

        return await this.unitOfWork.execute(async (client) => {
            await this.authorizationService.authorizeWrite(actor, "product:delete", client);

            // Lock product row
            const existingProduct =
                await this.productRepository.findByIdForUpdate(
                    productId,
                    tenantId,
                    client
                );

            if (!existingProduct) {
                fail(404, "Product not found.");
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
