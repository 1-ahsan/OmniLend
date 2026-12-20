import { check } from "../../domain/entities/Designation.js";

export function id(value) {
    check(typeof value === "string" && /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(value));
    return value.toLowerCase();
}

export function keys(data, allowed) {
    check(data && typeof data === "object" && !Array.isArray(data)
        && Object.keys(data).every(key => allowed.includes(key)));
}

export function filters(query) {
    keys(query, ["scope", "branchId", "active", "search", "page", "limit"]);
    const { scope = "all", branchId, active, search = "", page = "1", limit = "20" } = query;
    check(["all", "tenant", "branch", "system", "custom"].includes(scope)
        && [undefined, "true", "false"].includes(active)
        && typeof search === "string" && search.length <= 100 && !search.includes("\0")
        && [page, limit].every(n => typeof n === "string" && /^[1-9]\d{0,7}$/.test(n))
        && Number(limit) <= 100);
    return { scope, branchId: branchId === undefined ? null : id(branchId),
        active: active === undefined ? null : active === "true",
        search: search.trim(), page: Number(page), limit: Number(limit) };
}
