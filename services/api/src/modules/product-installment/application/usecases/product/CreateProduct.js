import { fail, productFields } from "./product-validation.js";
import Product from "../../../domain/entities/Product.js";

export default class CreateProduct {

    constructor({
        productRepository,
        auditLogService,
        unitOfWork
    }) {
        this.productRepository = productRepository;
        this.auditLogService = auditLogService;
        this.unitOfWork = unitOfWork;
    }

    async execute({ tenantId, userId, productData, client }) {
        if (!tenantId || !userId) fail(403, "Tenant account required.");
        const product = new Product({ tenantId, ...productFields(productData, true) });
        const save = async transaction => {
            await this.productRepository.lockEligibleTenant(tenantId, transaction);
            const created = await this.productRepository.create(product, transaction);
            await this.auditLogService.log({
                tenantId, userId, action: "PRODUCT_CREATED",
                entityType: "PRODUCT", entityId: created.id,
                description: `Product '${created.name}' was created.`,
                newValues: created,
                metadata: { productName: created.name, company: created.company, model: created.model }
            }, transaction);
            return created;
        };
        return client ? save(client) : this.unitOfWork.execute(save);
    }
}
