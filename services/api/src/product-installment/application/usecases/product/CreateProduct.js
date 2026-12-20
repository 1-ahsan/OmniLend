
import Product from "../../../domain/entities/Product.js";

export default class CreateProduct {

    constructor({
        productRepository,
        auditLogService
    }) {
        this.productRepository = productRepository;
        this.auditLogService = auditLogService;
    }

    async execute({
        tenantId,
        userId,
        productData,
        client = undefined
    }) {

        // 1. Validate required information
        if (!tenantId) {
            throw new Error("Tenant ID is required.");
        }

        if (!userId) {
            throw new Error("User ID is required.");
        }

        if (!productData?.name?.trim()) {
            throw new Error("Product name is required.");
        }
        console.log("product is creating")

        // 2. Prepare the Product entity
        const product = new Product({
            tenantId,
            name: productData.name.trim(),
            company: productData.company?.trim() || null,
            model: productData.model?.trim() || null,
            description: productData.description?.trim() || null,
            isActive: productData.isActive ?? true,
            modelAttributes:
                typeof productData.modelAttributes === "string"
                    ? JSON.parse(productData.modelAttributes)
                    : productData.modelAttributes ?? {}
        });

        // 3. Save product in database
        const createdProduct = await this.productRepository.create(
            product,
            client
        );

        // 4. Write audit log
        if (this.auditLogService) {

            await this.auditLogService.log({
                tenantId,
                userId,
                action: "PRODUCT_CREATED",
                entityType: "PRODUCT",
                entityId: createdProduct.id,
                description: `Product '${createdProduct.cname}' was created.`,
                // oldValues: "",
                metadata: {
                    productName: createdProduct.cname,
                    company: createdProduct.company,
                    model: createdProduct.model
                }
            }, client);
        }

        return createdProduct;
    }
}


/* {
    "tenantId": "tenant-uuid",
    "userId": "user-uuid",
    "productData": {
        "cname": "Refrigerator",
        "company": "Dawlance",
        "model": "91999",
        "description": "Double door refrigerator",
        "isActive": true,
        "modelAttributes": {
            "capacity": "20 cubic feet",
            "color": "Silver"
        }
    }
} */