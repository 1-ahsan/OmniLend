import { check, cleanText } from "../domain/vendor.js";

function positive(value, max) {
    check(typeof value === "string" && /^[1-9]\d*$/.test(value) && Number(value) <= max,
        400, "Invalid pagination");
    return Number(value);
}

export class SearchVendors {
    constructor(repository) {
        this.repository = repository;
    }

    async execute(actor, { q = "", status = "all", page = "1", limit = "20" }) {
        check(["all", "active", "inactive"].includes(status), 400, "Invalid vendor status");
        page = positive(page, 2147483647);
        limit = positive(limit, 100);
        const { data, total } = await this.repository.search(actor.tenantId, {
            q: cleanText(q, 100, "query"), active: status === "all" ? null : status === "active", page, limit
        });
        return { data, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } };
    }
}
