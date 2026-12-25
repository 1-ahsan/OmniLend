import {createHash} from "node:crypto";
import {check,fields,uuid,selection,reason} from "../../domain/purchase-return.js";
import {price} from "./price-purchase-return.js";

export class CreatePurchaseReturn {
    constructor(approve) { this.approve=approve; }

    async execute(ctx) {
        const {actor,repo,body,key,record}=ctx;
        fields(body,["purchaseId","units","reason"]);
        const purchaseId=uuid(body.purchaseId), why=reason(body), selectors=selection(body);
        check(typeof key==="string" && /^[!-~]{1,100}$/.test(key),400,"Idempotency-Key required");
        const hash=createHash("sha256").update(JSON.stringify([purchaseId,why,selectors])).digest("hex");
        const existing=await repo.replay(key,hash);
        if (existing) {
            if (actor.role==="MANAGER" && existing.status==="approved") {
                existing.reconciliation=await repo.reconciliation(existing.id);
            }
            return existing;
        }
        const purchase=await repo.lockPurchase(purchaseId);
        const values=await price(repo,purchaseId,selectors);
        const pending=await repo.create(purchase,why,values,key,hash);
        await repo.claim(pending);
        await record("created",null,pending,[]);
        if (actor.role==="MANAGER") return this.approve.execute({...ctx,old:pending},true);
        await record("submitted",null,pending,["owners","managers"]);
        return pending;
    }
}
