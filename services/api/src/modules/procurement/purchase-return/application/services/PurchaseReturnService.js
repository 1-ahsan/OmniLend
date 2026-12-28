import {check,uuid} from "../../domain/purchase-return.js";

const permissions={read:"view",eligible:"view",history:"history",reconciliation:"history",
    create:"create",update:"update",submit:"create",approve:"approve",reject:"reject"};
const roles={
    OWNER:["read","eligible","history","reconciliation"],
    MANAGER:["read","eligible","history","reconciliation","create","approve","reject"],
    DATA_OPERATOR:["read","eligible","history","create","update","submit"]
};

export class PurchaseReturnService {
    constructor(dependencies) { Object.assign(this,dependencies); }

    async execute(operation,actor,{id,body,key,filters={}}) {
        check(actor?.tenantId && roles[actor.role]?.includes(operation) &&
            (actor.role==="OWNER" || (actor.branchId && actor.employeeId)),403,"Return access denied");
        if (id!==undefined) id=uuid(id);
        const write=!["view","history"].includes(permissions[operation]);
        try {
            return await this.work.execute(async client=>{
                const repo=this.repository(client,actor), access=this.access(client,actor);
                const permission="purchase_return:"+permissions[operation];
                if (write) {
                    await access.lockBranch();
                    await this.authorizationService.authorizeWrite(actor, permission, client);
                    if (operation==="create" && actor.role==="MANAGER") {
                        await this.authorizationService.authorizeWrite(actor, "purchase_return:approve", client);
                    }
                } else {
                    await access.authorize(permission);
                }
                if (operation==="read" && !id && filters?.actionable==="true") {
                    check(roles[actor.role].includes("approve"),403,"Approval access denied");
                    await access.authorize("purchase_return:"+permissions.approve);
                }
                const old=write && id?await repo.find(id,true):null;
                if (old) {
                    check(Number.isSafeInteger(body?.version),400,"Version required");
                    check(body.version===old.version,409,"Return changed");
                }
                const useCase=["history","reconciliation"].includes(operation)?this.read:this[operation];
                return useCase.execute({operation,actor,repo,client,id,body,key,filters,old,
                    record:(...args)=>this.record(client,repo,actor,...args)});
            });
        } catch(error) {
            if (["23505","23514","23503"].includes(error.code)) check(false,409,"Duplicate or inconsistent return");
            throw error;
        }
    }

    async record(client,repo,actor,event,old,next,audiences) {
        const important=next.status==="approved";
        const base={tenantId:actor.tenantId,entityType:"purchase_return",entityId:next.id};
        const action="purchase_return."+event;
        await repo.event(event,old,next);
        const audit=(action,oldValues,newValues)=>this.audit.log({...base,action,branchId:next.branchId,
            userId:actor.id,oldValues,newValues,metadata:{important,reason:next.rejectionReason??next.reason}},client);
        await audit(action,old,next);
        if (important) {
            await audit("purchase_return.inventory_returned",{status:"AVAILABLE"},
                {status:"RETURNED_TO_VENDOR",units:next.units});
            await audit("purchase_return.ledger_posted",null,{entryId:next.ledgerEntryId,debit:next.totalAmount});
            await audit("purchase_return.allocations_reconciled",null,next.reconciliation);
        }
        for (const audience of audiences) {
            const ids=await repo.recipients(audience,next);
            if (!ids.length && audience==="operator") continue;
            check(ids.length,409,"Mandatory return recipient unavailable");
            const summary=important && audience==="owners"?" · Advance released "+next.reconciliation.releasedAdvance:"";
            const rows=await this.notifications.notifyMany({...base,actorUserId:actor.id,recipientUserIds:ids,
                type:action,title:"Purchase return "+event.replaceAll("_"," "),
                message:next.referenceNumber+" · Total "+next.totalAmount+summary,metadata:{important},
                deduplicationKey:[action,next.id,next.version,audience].join(":")},client);
            check(rows.length===ids.length,409,"Incomplete return notifications");
        }
    }
}
