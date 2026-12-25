
export default class Product {

    constructor({
        id = null,
        tenantId,
        name,
        company = null,
        model = null,
        description = null,
        isActive = true,
        modelAttributes = {},
        createdAt = null,
        updatedAt = null
    }) {
        this.id = id;
        this.tenantId = tenantId;
        this.name = name;
        this.company = company;
        this.model = model;
        this.description = description;
        this.isActive = isActive;
        this.modelAttributes = modelAttributes;
        this.createdAt = createdAt;
        this.updatedAt = updatedAt;
    }
}
