import { check as assertInput } from "./references.js";

// Preserve the original default error for identifiers and field lists.
function check(condition, statusCode = 400, message = "Invalid designation input") {
    assertInput(condition, statusCode, message);
}

export function id(value) {
    check(typeof value === "string" && /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(value));
    return value.toLowerCase();
}

export function keys(data, allowed) {
    check(data && typeof data === "object" && !Array.isArray(data)
        && Object.keys(data).every(key => allowed.includes(key)));
}

export function date(value) {
    check(typeof value === "string" && /^\d{4}-\d\d-\d\d$/.test(value) && !value.startsWith("0000")
        && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value,
        400, "Expected a valid YYYY-MM-DD date");
    return value;
}

export function pagination(query, extra = []) {
    keys(query, ["page", "limit", ...extra]);
    const { page = "1", limit = "20" } = query;
    check([page, limit].every(v => typeof v === "string" && /^[1-9]\d{0,7}$/.test(v))
        && Number(limit) <= 100, 400, "Invalid pagination");
    return { page: Number(page), limit: Number(limit) };
}
