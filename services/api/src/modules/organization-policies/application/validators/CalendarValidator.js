import { check } from "../../domain/entities/Designation.js";
export { date, pagination } from "../../../../shared/validation/workforceInputs.js";

export function timestamp(value) {
    check(value instanceof Date || (typeof value === "string" && /T.*(Z|[+-]\d\d:\d\d)$/.test(value)),
        400, "Expected an absolute timestamp");
    const result = new Date(value);
    check(Number.isFinite(result.valueOf()), 400, "Invalid timestamp");
    return result;
}
