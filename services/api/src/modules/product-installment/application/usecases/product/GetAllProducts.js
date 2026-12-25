import { directoryFilters, fail } from "./product-validation.js";

export default class GetAllProducts {

    constructor({ productRepository }) {
        this.productRepository = productRepository;
    }

    async execute({ tenantId, filters = {} }) {

        if (!tenantId) fail(403, "Tenant account required.");
        const filtersForQuery = directoryFilters(filters);
        const { data, total } = await this.productRepository.getAll(tenantId, filtersForQuery);
        const { page, limit } = filtersForQuery;
        if (!limit) return { data };
        return { data, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } };
    }
}
