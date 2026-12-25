import { check } from "../../domain/entities/Designation.js";
import { id, keys } from "../../../../shared/validation/workforceInputs.js";
export { id, keys };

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
