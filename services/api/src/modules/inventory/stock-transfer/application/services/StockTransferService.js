import {check,uuid} from "../../domain/stock-transfer.js";

export const reads={read:"view",sources:"create",eligible:"approve",history:"history",attempts:"history"};
const events={pending_approval:"requested",approved:"approved",in_transit:"dispatched",received:"received",
    cancelled:"cancelled",rejected:"rejected",resolved:"resolved",discrepancy:"discrepancy_reported"};

export class StockTransferService {
    constructor(dependencies) { Object.assign(this,dependencies); }

    async execute(operation,actor,{id,body,key,filters}) {
        const read=reads[operation];
        const owner=actor?.role==="OWNER";
        check(actor?.tenantId && (owner ? ["view","history"].includes(read) || operation==="resolve"
            :actor.role==="MANAGER" && actor.branchId && actor.employeeId && operation!=="resolve"),403,"Transfer access denied");
        if (id) id=uuid(id);
        if (!read) {
            check(body && typeof body==="object" && (!id || Number.isInteger(body.version)),400,"Transfer body and version required");
            check(typeof key==="string" && key.trim() && key.length<=150,400,"Idempotency-Key required");
        }
        try {
            return await this.work.execute(async client=>{
                const repo=this.repository(client,actor);
                if (!read) {
                    await repo.lockTenant();
                    const pair=id?await repo.branches(id):{source:uuid(body.sourceBranchId),destination:actor.branchId};
                    check(pair.source!==pair.destination,400,"Different branches required");
                    await repo.lockBranches(pair.source,pair.destination);
                    await this.authorizationService.authorizeWrite(actor, "stock_transfer:"+operation, client);
                } else {
                    await repo.authorize(read);
                }
                const old=id?await repo.find(id,!read):null;
                if (["eligible","approve","reject","dispatch"].includes(operation))
                    check(actor.branchId===old.sourceBranchId,403,"Source manager required");
                if (operation==="receive") check(actor.branchId===old.destinationBranchId,403,"Destination manager required");
                const context={actor,repo,old,body,client,filters,operation,inventory:this.inventory};
                if (read) return this.operations.read.execute(context);
                const request={id,body,branchId:actor.branchId};
                const saved=await repo.replay(operation,key,request);
                if (saved) return saved;
                if (id) check(body.version===old.version,409,"Stale transfer version");
                const result=await this.operations[operation].execute(context)??{};
                const next={...await repo.find(id??result.id),...result};
                await this.record(context,next);
                await repo.save(operation,key,request,next);
                return next;
            });
        } catch(error) {
            if (["23505","23514","23503","P0002"].includes(error.code))
                check(false,409,"Transfer integrity conflict");
            throw error;
        }
    }

    async record({client,repo,actor,old},next) {
        const action="stock_transfer."+events[next.status];
        const base={tenantId:actor.tenantId,entityType:"stock_transfer",entityId:next.id};
        const metadata={important:true,sourceBranchId:next.sourceBranchId,destinationBranchId:next.destinationBranchId,
            branchId:actor.branchId,reason:next.cancellationReason??next.rejectionReason??next.reason,
            resolution:next.resolution,attemptId:next.receipt?.attemptId,units:next.units.map(u=>u.inventoryUnitId)};
        await repo.event(old,next,metadata);
        const log={...base,userId:actor.id,branchId:actor.branchId??next.destinationBranchId,
            oldValues:old,newValues:next,metadata};
        await this.audit.log({...log,action},client);
        if (next.status==="approved" || next.status==="cancelled" && old.status==="approved")
            await this.audit.log({...log,action:"stock_transfer.inventory_"+(next.status==="approved"?"reserved":"released")},client);
        const users=await repo.recipients(next);
        check(users.some(u=>u.name==="OWNER"),409,"Owner unavailable");
        const recipientUserIds=users.filter(u=>u.id!==actor.id || u.name==="OWNER" || next.status==="discrepancy").map(u=>u.id);
        const rows=await this.notifications.notifyMany({...base,actorUserId:actor.id,recipientUserIds,
            type:action,title:"Stock transfer "+events[next.status].replaceAll("_"," "),message:next.transferNumber,
            metadata:{important:true},deduplicationKey:[action,next.id,next.version].join(":")},client);
        check(rows.length===recipientUserIds.length,409,"Incomplete notifications");
    }
}
