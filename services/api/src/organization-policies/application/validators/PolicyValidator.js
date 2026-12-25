import { id, keys } from "./DesignationValidator.js";
import { check } from "../../domain/entities/Designation.js";
import SalaryPolicy from "../../domain/entities/SalaryPolicy.js";
import ManagerLimit from "../../domain/entities/ManagerLimit.js";

export function instant(value) {
    if (value === undefined) return null;
    check(typeof value === "string" && /^\d{4}-\d\d-\d\d(T\d\d:\d\d(:\d\d(\.\d{1,3})?)?(Z|[+-]\d\d:\d\d))?$/.test(value)
        && Number.isFinite(Date.parse(value))
        && new Date(value.slice(0, 10)).toISOString().slice(0, 10) === value.slice(0, 10), 400, "Invalid effective date");
    return value;
}

export function input(salary, body, creating) {
    const key = salary ? "designationId" : "branchId";
    const allowed = salary ? ["minSalary", "maxSalary", "effectiveFrom"] : ["maxActiveManagers"];
    keys(body, creating ? [...allowed, key] : allowed);
    if (salary) {
        check(SalaryPolicy.cents(body.minSalary) <= SalaryPolicy.cents(body.maxSalary), 400, "Invalid salary range");
    } else ManagerLimit.validate(body.maxActiveManagers);
    return { ...body, scopeId: body[key] == null ? null : id(body[key]), at: instant(body.effectiveFrom) };
}

export function options(salary, query, owner) {
    const key = salary ? "designationId" : "branchId";
    keys(query, ["page", "limit", "history", "default", key]);
    const { page = "1", limit = "20", history = "false" } = query;
    check([page, limit].every(v => typeof v === "string" && /^[1-9]\d{0,7}$/.test(v))
        && Number(limit) <= 100 && ["true", "false"].includes(history)
        && [undefined, "true", "false"].includes(query.default));
    check(owner || history === "false", 403, "Owner required for history");
    return { page: Number(page), limit: Number(limit), history: history === "true",
        defaults: query.default === "true", scopeId: query[key] === undefined ? null : id(query[key]) };
}

export function resetOptions(body) {
    keys(body, ["scheduled", "reason"]);
    const { scheduled = "preserve", reason } = body;
    check(["preserve", "cancel"].includes(scheduled), 400, "Invalid scheduled policy action");
    check(reason === undefined || (typeof reason === "string" && reason.trim() &&
        reason.length <= 500 && !reason.includes("\0")), 400, "Invalid reset reason");
    return { scheduled, reason: reason?.trim() };
}
