import { check, statuses, uuid } from "../../domain/inventory-unit.js";

function number(value, max) {
    check(typeof value === "string" && /^[1-9]\d*$/.test(value) && Number(value) <= max, 400, "Invalid pagination");
    return Number(value);
}

export class ReadInventory {
    constructor(repository) { this.repository = repository; }

    async execute(actor, kind, filters = {}, id) {
        check(["OWNER","MANAGER","DATA_OPERATOR"].includes(actor?.role)
            && await this.repository.allowed(actor), 403, "Inventory access denied");
        const { branchId, productId, q = "", status, movementType, fromDate, toDate } = filters;
        const allowed = ["branchId","productId","q","page","limit"];
        if (kind !== "summary") allowed.push("fromDate","toDate",kind === "units" ? "status" : "movementType");
        check(Object.keys(filters).every(k => allowed.includes(k)) && typeof q === "string" && q.length <= 100
            && !q.includes("\0") && (status === undefined || statuses.includes(status))
            && (movementType === undefined || ["RECEIVED","SALE_ISSUED","RETURNED_TO_VENDOR","TRANSFER_RESERVED","TRANSFER_RELEASED",
                "TRANSFER_DISPATCHED","TRANSFER_RECEIVED","TRANSFER_DAMAGED","TRANSFER_LOST"].includes(movementType)), 400, "Invalid inventory filter");
        for (const date of [fromDate,toDate]) {
            if (date !== undefined) check(typeof date === "string" && /^[1-9]\d{3}-\d\d-\d\d$/.test(date)
                && Number.isFinite(Date.parse(date)) && new Date(date).toISOString().startsWith(date), 400, "Invalid date");
        }
        check(!fromDate || !toDate || fromDate <= toDate, 400, "Invalid date range");
        const page = number(filters.page ?? "1", 2147483647);
        const limit = number(filters.limit ?? "20", 100);
        const result = await this.repository.read(actor.tenantId, kind, {
            branch: branchId === undefined ? null : uuid(branchId),
            product: productId === undefined ? null : uuid(productId),
            unit: ["detail","history"].includes(kind) ? uuid(id) : null,
            q: q.trim(), status, movementType, fromDate, toDate, limit, offset: (page-1)*limit
        });
        check(result.visible, 404, "Inventory resource unavailable");
        if (kind === "detail") return result.data[0];
        return { data: result.data, pagination: { page, limit, total: result.total, totalPages: Math.ceil(result.total/limit) } };
    }
}
