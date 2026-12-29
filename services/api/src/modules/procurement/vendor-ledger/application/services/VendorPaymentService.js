import { check,uuid,money,sum } from "../../domain/vendor-payment.js";

const roles={
    OWNER:["read","history","correct"],
    MANAGER:["read","history","create","update","approve","reject","allocate","correct"],
    DATA_OPERATOR:["read","create","update","submit"]
};

export class VendorPaymentService {
    constructor(dependencies) { Object.assign(this,dependencies); }

    reconcileReturn(actor,doc,client) {
        check(client?.getTransactionStatus?.()==="T" && actor.role==="MANAGER" && doc.approvedBy===actor.id &&
            doc.branchId===actor.branchId && doc.status==="approved",409,"Active approved return required");
        return this.reconcile.execute(this.repository(client,actor),doc);
    }

    async execute(operation,actor,{id,body,key,filters,history}) {
        check(!history || operation==="read",400,"Invalid history operation");
        const access=history?"history":operation;
        check(actor?.tenantId && roles[actor.role]?.includes(access) &&
            (actor.role==="OWNER" || (actor.branchId && actor.employeeId)),403,"Payment access denied");
        if (id!==undefined) id=uuid(id);
        try {
            return await this.work.execute(async client=>{
                const repo=this.repository(client,actor);
                if (operation==="read") {
                    await repo.authorize("vendor_payment:"+(history?"history":"view"));
                } else {
                    await repo.lockBranch(id);
                    await this.authorizationService.authorizeWrite(actor, "vendor_payment:"+operation, client);
                    if (operation==="create" && actor.role==="MANAGER") {
                        await this.authorizationService.authorizeWrite(actor, "vendor_payment:approve", client);
                    }
                }
                if (operation==="read" && !id && filters?.actionable==="true") {
                    check(roles[actor.role].includes("approve"),403,"Approval access denied");
                    await repo.authorize("vendor_payment:approve");
                }
                if (operation==="read") return this.read.execute({repo,actor,id,filters,history});
                const old=id?await repo.find(id,true):null;
                if (old) {
                    check(Number.isSafeInteger(body?.version),400,"Version required");
                    check(body.version===old.version,409,"Payment changed");
                }
                const result=await this[operation].execute({actor,repo,old,body,key,client,vendors:this.vendors,
                    ledger:this.ledger(client,actor),
                    record:(...args)=>this.record(client,repo,actor,...args)});
                return {...result,allocatedAmount:result.status==="approved"?money(sum(result.allocations)):"0.00"};
            });
        } catch (error) {
            if (["23505","23514","23503"].includes(error.code)) check(false,409,"Duplicate or inconsistent payment");
            throw error;
        }
    }

    async record(client,repo,actor,event,old,next,reason,audiences) {
        const important=["corrected","approved","auto_approved","allocated"].includes(event);
        const action="vendor_payment."+event;
        await this.audit.log({tenantId:actor.tenantId,branchId:next.branchId,userId:actor.id,
            entityType:"vendor_payment",entityId:next.id,action,oldValues:old,newValues:next,
            metadata:{important,reason}},client);
        for (const audience of audiences) {
            const ids=await repo.recipients(audience,next);
            if (!ids.length && audience==="operator") continue;
            check(ids.length,409,"Mandatory notification recipient unavailable");
            const result=await this.notifications.notifyMany({tenantId:actor.tenantId,actorUserId:actor.id,
                recipientUserIds:ids,type:action,entityType:"vendor_payment",entityId:next.id,
                title:event==="corrected"?"Important — approved vendor payment corrected":"Vendor payment "+event.replaceAll("_"," "),
                message:next.referenceNumber+" · "+(event==="corrected"?old.amount+" → ":"")+next.amount,
                metadata:{important},deduplicationKey:[action,next.id,next.version,audience].join(":")},client);
            check(result.length===ids.length,409,"Incomplete financial notification");
        }
    }
}
