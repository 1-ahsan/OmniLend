import { check } from "./Designation.js";

export function saleApprovalPolicy(body) {
    check(body && typeof body === "object" && !Array.isArray(body) && Object.keys(body).length === 2, 400, "Invalid sale approval policy");
    const { minimumGuarantors, dueDay } = body;
    check(Number.isInteger(minimumGuarantors) && minimumGuarantors >= 0 && minimumGuarantors <= 2147483647, 400, "Invalid sale approval policy");
    check(Number.isInteger(dueDay) && dueDay >= 1 && dueDay <= 31, 400, "Invalid sale approval policy");
    return { minimumGuarantors, dueDay };
}
