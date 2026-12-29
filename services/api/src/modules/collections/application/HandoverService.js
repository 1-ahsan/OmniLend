import { formatMoney, parseMoney } from "../../../shared/money.js";
import { identifier, receiptAmount, requirePayment as check } from "../domain/payment.js";

function count(value) {
    if (typeof value === "string") {
        try { return formatMoney(parseMoney(value,14)); }
        catch (error) {
            if (!(error instanceof TypeError || error instanceof RangeError)) throw error;
        }
    }
    check(false,400,"Invalid counted amount");
}

function positive(value, fallback, max) {
    if (value === undefined) return fallback;
    check(typeof value === "string" && /^[1-9]\d*$/.test(value) && Number(value)<=max,400,"Invalid pagination");
    return Number(value);
}

export class HandoverService {
    constructor(deps) { Object.assign(this,deps); }

    #run(actor, operation, execute) {
        const operator = actor?.role === "DATA_OPERATOR";
        const manager = actor?.role === "MANAGER";
        const owner = actor?.role === "OWNER";
        const allowed = operation === "view" ? operator || manager || owner
            : ["decide","request","withdraw"].includes(operation) ? manager : operator;
        check(allowed && actor.tenantId && (owner || (actor.branchId && actor.employeeId)),403,"Access denied");
        return this.unitOfWork.execute(async client=>{
            // authorizeWrite holds tenant, branch, assignment and grant SHARE locks through commit.
            await this.authorization.authorizeWrite(actor,"cash_handover:"+operation,client);
            return execute(this.handoverRepository(actor,client),client);
        });
    }

    async #audit(actor,client,before,after,eventName=after.status) {
        const action = "cash_handover."+eventName;
        const event = {tenantId:actor.tenantId,entityType:"cash_handover",entityId:after.id};
        const metadata = {important:true};
        await this.audit.log({...event,branchId:actor.branchId,userId:actor.id,action,metadata,
            oldValues:before,newValues:after},client);
        const recipientUserIds = await this.ownerRecipientIds(actor.tenantId,client);
        if (recipientUserIds.length) await this.notifications.notifyMany({...event,recipientUserIds,
            actorUserId:actor.id,type:action,title:"Cash handover",message:"Handover "+eventName+".",metadata},client);
        return after;
    }

    initiate(actor,input) { return this.#reserve(actor,input,false); }
    request(actor,input) { return this.#reserve(actor,input,true); }

    #reserve(actor,input,requested) {
        return this.#run(actor,requested ? "request" : "initiate",async (repo,client)=>{
            const managerId = requested ? actor.employeeId : identifier(input?.managerId);
            const operatorId = requested ? identifier(input?.operatorId) : actor.employeeId;
            const amount = receiptAmount(input?.amount);
            const key = identifier(input?.requestKey);
            await this.repository(actor,client).lockCash(operatorId);
            const replay = await repo.replay(key,operatorId);
            if (replay) {
                check(replay.managerInitiated===requested && replay.managerId===managerId
                    && replay.operatorId===operatorId && replay.amount===amount,409,"Request key conflict");
                return replay;
            }
            check(await repo.manager(managerId),404,"Branch manager unavailable");
            check(await repo.operator(operatorId),404,"Branch operator unavailable");
            const row = await repo.reserve(operatorId,managerId,amount,key,requested);
            check(row,409,"Insufficient available cash or conflicting request key");
            return this.#audit(actor,client,null,row);
        });
    }

    withdraw(actor,id) { return this.#finish(actor,id,"withdraw"); }
    handOver(actor,id) { return this.#finish(actor,id,"hand_over"); }
    cancel(actor,id) { return this.#finish(actor,id,"cancel"); }
    decide(actor,id,amount) { return this.#finish(actor,id,"decide",amount); }

    #finish(actor,id,operation,value) {
        return this.#run(actor,operation,async (repo,client)=>{
            const current = await repo.find(identifier(id));
            const cancel = operation==="cancel" || operation==="withdraw";
            check(current && (actor.role==="DATA_OPERATOR" ? current.operatorId===actor.employeeId : current.managerId===actor.employeeId),404,"Handover unavailable");
            await this.repository(actor,client).lockCash(current.operatorId);
            const row = await repo.find(current.id,true);
            check(row,404,"Handover unavailable");
            if (operation==="hand_over") {
                check(row.managerInitiated,409,"Manager request required");
                if (row.handedOverAt) return row;
                const result=await repo.acknowledge(row.id);
                check(result,409,"Request no longer pending");
                return this.#audit(actor,client,row,result,"handed_over");
            }
            if (cancel) {
                check(row.managerInitiated===(operation==="withdraw") && !row.handedOverAt,
                    409,"Handover cannot be cancelled");
            } else check(!row.managerInitiated || row.handedOverAt,409,"Awaiting Operator handover");
            const counted = cancel ? null : count(value);
            const status = cancel ? "cancelled" : counted===row.amount ? "confirmed" : "rejected";
            if (row.status===status && row.countedAmount===counted) return row;
            check(row.status==="pending",409,"Handover already decided");
            const result = await repo.finish(row.id,status,counted);
            check(result,409,"Handover changed");
            // Rejection must commit so the reservation is released and the mismatch audited.
            return this.#audit(actor,client,row,result,operation==="withdraw" ? "withdrawn" : status);
        });
    }

    history(actor,query={}) {
        return this.#run(actor,"view",async repo=>{
            check(Object.keys(query).every(k=>["page","limit"].includes(k)),400,"Invalid history filter");
            const page=positive(query.page,1,1000000), limit=positive(query.limit,25,100);
            const rows=await repo.history(limit+1,(page-1)*limit);
            return {data:rows.slice(0,limit),pagination:{page,limit,hasMore:rows.length>limit}};
        });
    }

    details(actor,id) {
        return this.#run(actor,"view",async repo=>{
            const row=await repo.find(identifier(id));
            check(row,404,"Handover unavailable");
            return row;
        });
    }

    async receipt(actor,id) {
        const row=await this.details(actor,id);
        check(row.status==="confirmed",404,"Receipt unavailable");
        return {type:"cash_handover",transactionId:row.id,branchId:row.branchId,operatorId:row.operatorId,
            receivedBy:row.managerId,amount:row.amount,confirmedAt:row.decidedAt};
    }

    balances(actor,query={}) {
        return this.#run(actor,"view",async repo=>{
            const owner=actor.role==="OWNER", operator=actor.role==="DATA_OPERATOR";
            const allowed=owner ? ["branchId","managerId","operatorId"] : operator ? [] : ["operatorId","managerId"];
            check(Object.keys(query).every(k=>allowed.includes(k)) &&
                !(query.managerId!==undefined && query.operatorId!==undefined),400,"Invalid custody filters");
            const branchId=owner ? identifier(query.branchId) : actor.branchId;
            const manager=!operator && query.operatorId===undefined;
            const id=operator ? actor.employeeId : identifier(manager ?
                query.managerId ?? (owner ? undefined : actor.employeeId) : query.operatorId);
            const result=await repo.balance(branchId,id,manager);
            check(result,404,"Custodian unavailable");
            return {branchId,...(manager ? {managerId:id} : {operatorId:id}),...result};
        });
    }
}
