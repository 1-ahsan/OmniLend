import { fail, productFields, validateId } from "./product-validation.js";

export default class UpdateProduct {

    constructor({
        authorizationService,
        productRepository,
        auditLogService,
        unitOfWork
    }) {
        this.authorizationService = authorizationService;
        this.productRepository = productRepository;
        this.auditLogService = auditLogService;
        this.unitOfWork = unitOfWork;
    }

    async execute({ productId, actor, productData }) {
        const { tenantId, id: userId } = actor;
        if (!tenantId || !userId) fail(403, "Tenant account required.");
        validateId(productId);
        const changes = productFields(productData);
        return this.unitOfWork.execute(async client => {
            await this.authorizationService.authorizeWrite(actor, "product:update", client);
            const previous = await this.productRepository.findByIdForUpdate(productId, tenantId, client);
            if (!previous) fail(404, "Product not found.");
            const updated = await this.productRepository.update(
                productId, tenantId, { ...previous, ...changes }, client
            );
            await this.auditLogService.log({
                tenantId, userId, action: "PRODUCT_UPDATED",
                entityType: "PRODUCT", entityId: updated.id,
                description: `Product '${updated.name}' was updated.`,
                oldValues: previous, newValues: updated,
                metadata: { previousData: previous, updatedData: updated }
            }, client);
            return updated;
        });
    }
}
