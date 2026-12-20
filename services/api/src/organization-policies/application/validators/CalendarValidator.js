import { check } from "../../domain/entities/Designation.js";
import { keys } from "./DesignationValidator.js";

export function date(value) {
    check(typeof value === "string" && /^\d{4}-\d\d-\d\d$/.test(value) && !value.startsWith("0000")
        && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value,
        400, "Expected a valid YYYY-MM-DD date");
    return value;
}

export function timestamp(value) {
    check(value instanceof Date || (typeof value === "string" && /T.*(Z|[+-]\d\d:\d\d)$/.test(value)),
        400, "Expected an absolute timestamp");
    const result = new Date(value);
    check(Number.isFinite(result.valueOf()), 400, "Invalid timestamp");
    return result;
}

export function pagination(query, extra = []) {
    keys(query, ["page", "limit", ...extra]);
    const { page = "1", limit = "20" } = query;
    check([page, limit].every(v => typeof v === "string" && /^[1-9]\d{0,7}$/.test(v))
        && Number(limit) <= 100, 400, "Invalid pagination");
    return { page: Number(page), limit: Number(limit) };
}
