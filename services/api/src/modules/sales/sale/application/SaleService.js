import { check,uuid } from "../../../identity/person/domain/Person.js";
import { display } from "../domain/Sale.js";

export class SaleService {
    constructor(dependencies) { Object.assign(this,dependencies); }

    async scope(actor,client,permission) {
        check(client?.getTransactionStatus?.()==="T",400,"Active transaction required");
        check(actor?.role==="MANAGER" && actor.branchId && actor.employeeId && actor.tenantId,
            403,"Branch sale access denied");
        const repo = this.repository(actor,client);
        await repo.lockScope(permission==="sale:approve");
        await this.authorization.authorizeWrite(actor,permission,client);
        return {actor,repo,client};
    }

    execute(actor,action,id,body) {
        return this.transactions.execute(async client=>{
            const context = await this.scope(actor,client,"sale:"+action);
            const {repo}=context;
            if (action==="approve") {
                const sale = await this.approve.execute(context,uuid(id),body);
                const result = await this.describe(context,sale);
                await this.record(context,"sale.approved",null,result);
                return result;
            }
            const locked = await repo.lock(uuid(id));
            const previous = await this.describe(context,locked);
            if (action==="view") return previous;
            check(action==="cancel",400,"Unknown sale operation");
            const result = display(await this.cancel.execute(context,previous,body));
            await this.record(context,"sale.cancelled",previous,result);
            return result;
        });
    }

    async describe({actor,client},sale) {
        if (sale.status==="cancelled") return display(sale);
        const state = await this.collections.read(actor,sale,client);
        const result = display(sale,state);
        return result;
    }

    // Collections owns the transaction and payment authorization. Lock before posting.
    async lockReceivable(actor,saleId,client) {
        const context = await this.scope(actor,client,"sale:view");
        const sale = await context.repo.lock(uuid(saleId));
        check(sale.status!=="cancelled",409,"Sale cancelled");
        return this.describe(context,sale);
    }

    async syncCollectionState(actor,saleId,client) {
        const context = await this.scope(actor,client,"sale:view");
        const sale = await context.repo.lock(uuid(saleId));
        check(sale.status!=="cancelled",409,"Sale cancelled");
        const current = await this.describe(context,sale);
        const status = current.outstanding==="0.00" ? "completed" : "approved";
        if (sale.status===status) return current;
        await context.repo.settle(sale.id,status);
        const result = {...current,status};
        await this.record(context,"sale.collection_state_changed",current,result);
        return result;
    }

    async record({actor,client,repo},action,oldValues,newValues) {
        const event = {tenantId:actor.tenantId,entityType:"sale",entityId:newValues.id,metadata:{important:true}};
        await this.audit.log({...event,action,userId:actor.id,branchId:actor.branchId,oldValues,newValues},client);
        const recipientUserIds = await repo.owners();
        check(recipientUserIds.length,409,"Owner unavailable");
        const rows = await this.notifications.notifyMany({...event,actorUserId:actor.id,recipientUserIds,
            type:action,title:"Sale "+newValues.status,message:"Review sale "+newValues.id},client);
        check(rows.length===recipientUserIds.length,409,"Owner notification failed");
    }
}
