import { check, uuid } from "../../domain/purchase.js";

const permissions = {
    create:"create",update:"update",submit:"create",approve:"approve",reject:"reject",correct:"correct",read:"view"
};
const roles = {
    OWNER:["read","correct"],MANAGER:["read","create","update","approve","reject","correct"],
    DATA_OPERATOR:["read","create","update","submit"]
};

export class PurchaseService {
    constructor(dependencies) { Object.assign(this,dependencies); }

    async execute(operation,actor,{id,body,filters,key,history}={}) {
        check(actor?.tenantId && roles[actor.role]?.includes(operation)
            && (actor.role==="OWNER" || (actor.branchId && actor.employeeId)),403,"Purchase access denied");
        if (id !== undefined) id=uuid(id);
        try {
            return await this.work.execute(async client => {
                const repo = this.repository(client,actor);
                if (operation==="read") {
                    await repo.authorize(permissions.read);
                } else {
                    await repo.lockBranch(id);
                    await this.authorizationService.authorizeWrite(actor, "purchase:"+permissions[operation], client);
                    if (operation==="create" && actor.role==="MANAGER") {
                        await this.authorizationService.authorizeWrite(actor, "purchase:approve", client);
                    }
                }
                if (operation==="read" && !id && filters?.actionable==="true") {
                    check(roles[actor.role].includes("approve"),403,"Approval access denied");
                    await repo.authorize(permissions.approve);
                }
                if (operation==="read") return this.read.execute(repo,actor,id,filters,history);
                const old = id ? await repo.lockPurchase(id) : null;
                if (old) {
                    check(Number.isSafeInteger(body?.version),400,"Version required");
                    check(body.version===old.version,409,"Purchase has changed");
                }
                const context = { repo,actor,client,old,body,key,
                    vendor:vendorId=>this.vendors.forNewPurchase(actor,vendorId,client),
                    log:(event,before,next,reason)=>this.log(actor,client,event,before,next,reason),
                    notify:(event,purchase,audience)=>this.notify(repo,actor,client,event,purchase,audience,old) };
                return this[operation].execute(context);
            });
        } catch (error) {
            if (error.code==="23505") check(false,409,"Duplicate purchase identifier or reference");
            if (error.code==="22003") check(false,400,"Purchase amount exceeds maximum");
            throw error;
        }
    }

    log(actor,client,event,before,next,reason) {
        return this.audit.log({ tenantId:actor.tenantId,branchId:next.branchId,userId:actor.id,
            entityType:"purchase",entityId:next.id,action:"purchase."+event,oldValues:before,newValues:next,
            metadata:{ important:["approved","auto_approved","received","corrected"].includes(event),reason } },client);
    }

    async notify(repo,actor,client,event,purchase,audience="owners",before) {
        const managers = audience==="managers";
        const ids = await repo.recipients(managers ? purchase.branchId : null,
            audience==="operator" ? purchase.createdBy : null);
        // A departed operator must not prevent a manager from resolving a pending submission.
        if (audience==="operator" && !ids.length) return;
        check(ids.length && ids[0],409,managers ? "No eligible branch manager" : "Notification recipient unavailable");
        const important = ["corrected","received","auto_approved"].includes(event);
        const result = await this.notifications.notifyMany({
            tenantId:actor.tenantId,actorUserId:actor.id,recipientUserIds:ids,
            type:"purchase."+event,entityType:"purchase",entityId:purchase.id,
            title:event==="corrected" ? "Important — approved purchase modified" : "Purchase "+event.replaceAll("_"," "),
            message:purchase.referenceNumber+" · Total "+
                (event==="corrected" ? before.totalAmount+" → " : "")+purchase.totalAmount,
            metadata:{ important },deduplicationKey:["purchase",purchase.id,event,purchase.version,audience].join(":")
        },client);
        check(result.length===ids.length,409,"Purchase notification incomplete");
    }
}
