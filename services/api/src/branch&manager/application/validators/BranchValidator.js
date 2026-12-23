import { check } from "../usecases/branches/BranchMutation.js";

function text(value, label, limit) {
    check(value != null, 400, label + " is required");
    check(typeof value === "string", 400, label + " must be a string");
    const trimmed = value.trim();
    check(trimmed, 400, label + " is required");
    check(!trimmed.includes("\0") && trimmed.isWellFormed(), 400, label + " contains invalid characters");
    check([...trimmed].length <= limit, 400, label + " cannot exceed " + limit + " characters");
    return trimmed;
}

function descriptiveText(value, label, limit) {
    const result = text(value, label, limit);
    check(/\p{L}/u.test(result), 400, label + " must contain at least one letter");
    return result;
}

function phone(value) {
    const result = text(value, "Branch phone", 30);
    const digits = result.replace(/[ -]/g, "");
    check(/^\+?\d+(?:[ -]\d+)*$/.test(result) && /^\+?\d{10,15}$/.test(digits),
        400, "Branch phone must contain 10 to 15 digits with optional leading + and spaces or hyphens between digits");
    return result;
}

function date(value) {
    if (value === null) return null;
    const result = text(value, "Opening date", 10);
    const message = "Opening date must be a valid calendar date in YYYY-MM-DD format";
    check(/^(?!0000)\d{4}-\d{2}-\d{2}$/.test(result), 400, message);
    const parsed = new Date(result + "T00:00:00Z");
    check(Number.isFinite(parsed.getTime()) && parsed.toISOString().startsWith(result), 400, message);
    return result;
}

const editable = {
    branchName: value => descriptiveText(value, "Branch name", 150),
    branchPhone: phone,
    branchAddress: value => descriptiveText(value, "Branch address", 500),
    region: value => descriptiveText(value, "Region", 100),
    openingDate: date
};

export default class BranchValidator {
    static validate(data, { partial = false } = {}) {
        check(data && typeof data === "object" && !Array.isArray(data), 400, "Branch details must be an object");
        const result = {};
        if (partial) {
            check(!Object.hasOwn(data, "code"), 400, "Branch code cannot be updated");
        } else {
            result.code = text(data.code, "Branch code", 30);
            check(/^[a-z0-9]+(?:[-._][a-z0-9]+)*$/i.test(result.code),
                400, "Branch code must use letters or digits with optional internal hyphens, underscores or dots");
        }
        for (const [field, validate] of Object.entries(editable)) {
            if ((partial || field === "openingDate") && !Object.hasOwn(data, field)) continue;
            result[field] = validate(data[field]);
        }
        check(Object.keys(result).length, 400, "Provide at least one editable branch field");
        return result;
    }
}
