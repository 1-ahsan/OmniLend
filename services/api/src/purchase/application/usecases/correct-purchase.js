import { check, changes, fields, reason, cost, uuid, difference } from "../../domain/purchase.js";

export class CorrectPurchase {
    constructor(ledger) { this.ledger=ledger; }

    async execute({actor,client,repo,old,body,log,notify}) {
        changes(body,["reason","version"]);
        const why=reason(body);
        check(old.status==="received",409,"Received purchase required");
        const ids=new Set();
        for (const item of body.items ?? []) {
            fields(item,["purchaseItemId","unitCost"]);
            const id=uuid(item.purchaseItemId);
            check(!ids.has(id),400,"Duplicate purchase item");
            ids.add(id);
            cost(item.unitCost);
        }
        if (body.items || body.purchaseDate) {
            check(!await repo.dependencies(old.id),409,"Dependent transactions prevent correction");
        }
        if (body.items) await repo.setCosts(old.id,body.items);
        const next=await repo.save(old.id,"received",body);
        check(next.notes!==old.notes || next.purchaseDate!==old.purchaseDate
            || next.items.some((item,i)=>item.unitCost!==old.items[i].unitCost),400,"Correction must change purchase");
        await this.ledger.postAdjustment(actor,old,next,client);
        await repo.correction(old,next,why);
        await log("corrected",old,next,why);
        await notify("corrected",next);
        return {...next,previousTotal:old.totalAmount,difference:difference(old.totalAmount,next.totalAmount)};
    }
}
