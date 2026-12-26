import { fail, productFields, validateId } from "./product-validation.js";

export default class UpdateProduct {

    constructor({
        productRepository,
        auditLogService,
        unitOfWork
    }) {
        this.productRepository = productRepository;
        this.auditLogService = auditLogService;
        this.unitOfWork = unitOfWork;
    }

    async execute({ productId, tenantId, userId, productData }) {
        if (!tenantId || !userId) fail(403, "Tenant account required.");
        validateId(productId);
        const changes = productFields(productData);
        return this.unitOfWork.execute(async client => {
            await this.productRepository.lockEligibleTenant(tenantId, client);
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
