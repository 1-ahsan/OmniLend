import { check, fields, batch } from "../../domain/purchase.js";

export class ApprovePurchase {
    constructor(inventory,ledger) { this.ledger=ledger; this.inventory=inventory; }

    async execute({repo,actor,old,body,vendor,client,log,notify},automatic=false) {
        if (!automatic) fields(body,["version"]);
        check(old.status==="pending_approval",409,"Pending purchase required");
        check(!await repo.hasReceipts(old.id),409,"Purchase already has inventory");
        await vendor(old.vendorId);
        await repo.validateProducts(old.items);
        const input=batch(old);
        await repo.reserve(old.id,true);
        const approved=await repo.save(old.id,"approved",{},!automatic);
        check(approved.totalAmount===old.totalAmount,409,"Purchase total changed");
        await log(automatic?"auto_approved":"approved",old,approved);
        const ids=await this.inventory.receiveUnits(actor,input,client);
        check(ids.length===old.totalQuantity,409,"Incomplete receipt");
        await repo.reserve(old.id,false);
        const received=await repo.save(old.id,"received",{},false);
        await this.ledger.postReceipt(actor,received,client);
        await log("received",approved,received);
        await notify(automatic?"auto_approved":"received",received);
        if (!automatic) await notify("approved",received,"operator");
        return {...received,approvalMode:automatic?"automatic":"manual"};
    }
}
