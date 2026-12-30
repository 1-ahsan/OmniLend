function deny(statusCode) {
    throw Object.assign(new Error("Dashboard unavailable"), { statusCode });
}

function sections(role, permissions) {
    const has = code => permissions.includes(code);
    const operator = role === "DATA_OPERATOR";
    const allowed = [];
    if (has("sale:view")) {
        allowed.push("sales");
        if (!operator) allowed.push("receivables");
        if (role === "MANAGER" && has("employee:view")) allowed.push("recovery");
        if (role === "OWNER" && has("branch:view") && has("payment:view")) allowed.push("branches");
    }
    if (has("payment:view")) allowed.push("collections");
    if (has("cash_handover:view")) allowed.push("cashCustody", "handovers");
    if (!operator && has("inventory:view")) allowed.push("inventory");
    if (role !== "OWNER" && has("sale_draft:view")) allowed.push("drafts");
    return Object.freeze(allowed);
}

function financials(result, allowed, operator) {
    const data = {};
    const fields = {
        sales: operator ? ["todayCount"] : ["todayCount", "todayAmount"],
        collections: ["todayAmount"],
        receivables: ["outstandingAmount", "overdueAmount", "overdueCount"],
        cashCustody: operator ? ["operatorAmount", "availableAmount"] : ["operatorAmount", "availableAmount", "managerAmount"],
        handovers: ["pendingCount", "pendingAmount"]
    };
    for (const key of allowed) {
        if (key === "inventory" || key === "drafts") continue;
        if (result[key] == null) deny(503);
        if (!fields[key]) {
            data[key] = result[key];
            continue;
        }
        data[key] = {};
        for (const name of fields[key]) {
            const value = result[key][name];
            if (typeof value === "number" || typeof value === "string") data[key][name] = value;
        }
    }
    return data;
}

export class GetDashboard {
    constructor({ unitOfWork, sessions, authorization, repository, getDashboardFinancials }) {
        Object.assign(this, { unitOfWork, sessions, authorization, repository, getDashboardFinancials });
    }

    async execute(actor) {
        const { tenantId, branchId, employeeId, accountType, role } = actor;
        if (!tenantId || !["OWNER", "MANAGER", "DATA_OPERATOR"].includes(role)) deny(403);
        if (role === "OWNER" ? branchId !== null || employeeId !== null : !branchId || !employeeId) deny(403);

        return this.unitOfWork.execute(async client => {
            const snapshot = await this.repository.snapshot(client);
            if (!(actor.exp > Date.now() / 1000) || actor.mustChangePassword !== false ||
                !await this.sessions.isCurrentSession(actor, client)) deny(401);
            const permissions = await this.authorization.getEffectivePermissions(actor.id, client);
            const authorizedSections = sections(role, permissions);
            if (!authorizedSections.length) deny(403);
            const context = { client, tenantId, branchId, employeeId, accountType, role,
                ...snapshot, authorizedSections };
            const data = { businessDate: snapshot.businessDate, asOf: snapshot.asOf };
            if (authorizedSections.includes("inventory")) data.inventory = await this.repository.inventory(context);
            if (authorizedSections.includes("drafts")) data.drafts = await this.repository.drafts(context);
            if (authorizedSections.some(key => key !== "inventory" && key !== "drafts")) {
                const result = await this.getDashboardFinancials(context);
                Object.assign(data, financials(result, authorizedSections, role === "DATA_OPERATOR"));
            }
            return data;
        });
    }
}
