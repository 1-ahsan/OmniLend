import { createHash } from "node:crypto";
import { check, changes, validateItems, batch } from "../../domain/purchase.js";

export class CreatePurchase {
    constructor(vendors,approve) { this.vendors=vendors; this.approve=approve; }

    async execute(context) {
        const { repo,actor,body,key,client,log,notify,vendor }=context;
        check(typeof key==="string" && /^[!-~]{1,100}$/.test(key),400,"Idempotency-Key required");
        changes(body,["vendorId","vendor"]);
        check(("vendorId" in body)!==("vendor" in body),400,"Select or create one vendor");
        validateItems(body.items);
        const automatic=actor.role==="MANAGER";
        if (automatic) await repo.authorize("approve");
        const hash=createHash("sha256").update(JSON.stringify(body)).digest("hex");
        const existing=await repo.replay(key,hash);
        if (existing) return existing;
        const supplier=body.vendorId ? await vendor(body.vendorId) : await this.vendors.create(actor,body.vendor,client);
        const id=await repo.create(body,supplier.id,key,hash);
        await repo.replaceItems(id,body.items);
        const purchase=await repo.save(id,"pending_approval",{},false);
        batch(purchase);
        await repo.reserve(id,true);
        await log("created",null,purchase);
        if (automatic) return this.approve.execute({...context,old:purchase},true);
        await log("submitted",null,purchase);
        await notify("submitted",purchase,"managers");
        return purchase;
    }
}
