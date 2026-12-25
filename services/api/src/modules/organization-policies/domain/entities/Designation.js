export function check(condition, statusCode = 400, message = "Invalid designation input") {
    if (!condition) throw Object.assign(new Error(message), { statusCode });
}

export default class Designation {
    static nameOf(value) {
        check(typeof value === "string");
        const name = value.normalize("NFKC").trim().replace(/\s+/gu, " ");
        check(name.length <= 100 && /[\p{L}\p{N}]/u.test(name) && !/[\p{Cc}\p{Cf}]/u.test(name));
        const key = name.toLowerCase().replace(/[^a-z0-9]/g, "");
        check(!["branchmanager", "dataoperator", "salesagent", "recoveryagent",
            "securityguard", "sweeper", "manager", "operator"].includes(key), 400, "Reserved designation");
        return name;
    }

    static assertEditable(actor, row) {
        check(!row.is_system && (actor.owner || (actor.branchId && actor.branchId === row.branch_id)),
            403, "Designation is protected");
    }
}
