import { PostgresDashboardFinancials } from "../infrastructure/PostgresDashboardFinancials.js";

const personal = ["sales","collections","cashCustody","handovers"];
const branch = [...personal,"receivables","recovery"];

function metrics(row, sections, operator) {
    const result = {};
    if (sections.has("sales")) {
        result.sales = {todayCount:row.sales_count};
        if (!operator) result.sales.todayAmount = row.sales_amount;
    }
    if (sections.has("collections")) result.collections = {todayAmount:row.collected};
    if (sections.has("receivables")) result.receivables = {
        outstandingAmount:row.outstanding, overdueAmount:row.overdue, overdueCount:row.overdue_count
    };
    if (sections.has("cashCustody")) {
        result.cashCustody = {operatorAmount:row.held, availableAmount:row.available};
        if (!operator) result.cashCustody.managerAmount = row.sent;
    }
    if (sections.has("handovers")) result.handovers = {pendingCount:row.pending_count,pendingAmount:row.pending};
    if (sections.has("recovery")) result.recovery = row.workload;
    return result;
}

export async function getDashboardFinancials(context) {
    const {client,tenantId,branchId,employeeId,accountType,role,authorizedSections} = context;
    const owner = accountType==="tenant_owner" && role==="OWNER";
    const manager = accountType==="tenant_manager" && role==="MANAGER";
    const operator = accountType==="tenant_user" && role==="DATA_OPERATOR";
    const agent = accountType==="tenant_user" && role==="RECOVERY_AGENT";
    if (!tenantId || branchId===undefined || !(owner || ((manager || operator || agent) && branchId && employeeId))) {
        throw Object.assign(new Error("Invalid dashboard scope"),{statusCode:403});
    }
    const allowed = owner ? [...branch,"branches"] : manager ? branch : operator ? personal : ["recovery"];
    const sections = new Set([...authorizedSections].filter(key=>allowed.includes(key)));
    if (!sections.size) return {};
    if (client?.getTransactionStatus?.()!=="T") throw new Error("Active dashboard transaction required");
    const compare = sections.has("branches");
    const rows = await new PostgresDashboardFinancials(client).aggregate(context,{
        operatorId:operator ? employeeId : null, agentId:agent ? employeeId : null,
        schedules:compare || sections.has("receivables") || sections.has("recovery"),
        recovery:sections.has("recovery"), compare
    });
    const [total,...branches] = rows;
    const result = metrics(total,sections,operator);
    if (compare) result.branches = branches.map(row=>({
        branchId:row.id, branchName:row.branch_name, ...metrics(row,new Set(personal.concat("receivables").filter(key=>sections.has(key))),false)
    }));
    return result;
}
