import { check,uuid } from "../../../identity/person/domain/Person.js";
import { businessDate,lifecycle,matches,readFilters } from "../domain/SaleLifecycle.js";

function project(actor,sale,progress,detail) {
    const {id,branchId,approvedAt,mode,totalAmount,downPaymentDue,months,deliveredAt,cancelledAt} = sale;
    const {installments,...summary} = progress;
    const status = sale.status==="cancelled" ? "cancelled" : progress.settled ? "completed" : "approved";
    const result = {id,branchId,approvedAt,mode,totalAmount,downPaymentDue,months,deliveredAt,cancelledAt,status,...summary};
    if (!detail) return result;
    if (actor.role==="MANAGER") {
        const {cursor,...full} = sale;
        return {...full,...result,installments};
    }
    // No participant links, employee identifiers, internal pricing rules or free-text reasons.
    const {approval,timezone,minimumDownPayment} = sale.policySnapshot;
    return {...result,installments,policySnapshot:{approval,timezone,minimumDownPayment},
        items:sale.items.map(({productId,sellingPrice})=>({productId,sellingPrice}))};
}

export class ReadSales {
    constructor(dependencies) { Object.assign(this,dependencies); }

    async overdue(actor,repo,client,filters,agent) {
        const today=businessDate(this.clock()), data=[];
        let after,skip=filters.offset;
        do {
            const {sales}=await repo.readHeaders(filters,undefined,after);
            const assigned=sales.filter(s=>s.status==="approved" && s.recoveryAgentId
                && (!agent || s.recoveryAgentId===agent));
            if (assigned.length) {
                const schedules=await repo.schedules(assigned.map(s=>s.id));
                const states=await this.collections.readMany(actor,assigned,client);
                for (const sale of assigned) {
                    const progress=lifecycle(sale,schedules.get(sale.id),states.get(sale.id),today);
                    for (const line of progress.installments) {
                        if (!line.overdue) continue;
                        if (skip>0) { skip--; continue; }
                        data.push({saleId:sale.id,recoveryAgentId:sale.recoveryAgentId,
                            recoveryAssignmentRevision:sale.recoveryAssignmentRevision,
                            installmentId:line.id,installmentNo:line.installmentNo,dueDate:line.dueDate,
                            amount:line.amount,paid:line.paid,outstanding:line.outstanding});
                        if (data.length>filters.limit) return data;
                    }
                }
            }
            after=sales.length===100 ? sales.at(-1) : null;
        } while (after);
        return data;
    }

    async execute(actor,id,query={}) {
        const owner = actor?.role==="OWNER" && actor.accountType==="tenant_owner" && actor.branchId===null;
        check(actor?.tenantId && (owner || (["MANAGER","DATA_OPERATOR"].includes(actor.role)
            && actor.branchId && actor.employeeId)),403,"Sale access denied");
        if (id!==undefined) id=uuid(id);
        const filters = readFilters(actor,query,Boolean(id));
        return this.transactions.execute(async client=>{
            const repo = this.repository(actor,client);
            await repo.lockScope(!owner,filters.branch);
            await this.authorization.authorizeWrite(actor,"sale:view",client);
            const today = businessDate(this.clock());
            const {page,limit,offset} = filters;
            const data = [];
            let after, count=0;
            // A financial filter must run before pagination. Traverse stable, bounded batches
            // under the tenant lock without storing a second set of account balances.
            do {
                const {sales,total} = await repo.readHeaders(filters,id,after);
                if (!sales.length) {
                    if (total!==undefined) count=total;
                    break;
                }
                const open = sales.filter(s=>s.status!=="cancelled");
                const schedules = await repo.schedules(open.map(s=>s.id));
                const states = this.collections.readMany && open.length
                    ? await this.collections.readMany(actor,open,client) : null;
                for (const sale of sales) {
                    const state = sale.status==="cancelled" ? null : states
                        ? states.get(sale.id) : await this.collections.read(actor,sale,client);
                    const progress = lifecycle(sale,schedules.get(sale.id),state,today);
                    if (id) {
                        sale.items=await repo.readItems(sale);
                        return project(actor,sale,progress,true);
                    }
                    if (!matches(progress,filters)) continue;
                    if ((total!==undefined || count>=offset) && data.length<limit)
                        data.push(project(actor,sale,progress,false));
                    count++;
                }
                if (total!==undefined) {
                    count=total;
                    break;
                }
                after=sales.length===100 ? sales.at(-1) : null;
            } while (after);
            check(!id,404,"Sale unavailable");
            return {data,pagination:{page,limit,total:count,totalPages:Math.ceil(count/limit)}};
        });
    }
}
