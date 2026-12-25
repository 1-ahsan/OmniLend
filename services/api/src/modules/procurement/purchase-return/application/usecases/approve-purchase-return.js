import {check,fields} from "../../domain/purchase-return.js";
import {price} from "./price-purchase-return.js";

export class ApprovePurchaseReturn {
    constructor(inventory,ledger,payments) { Object.assign(this,{inventory,ledger,payments}); }

    async execute({actor,client,repo,old,body,record},automatic=false) {
        if (!automatic) fields(body,["version"]);
        check(old.status==="pending_approval",409,"Pending return required");
        await repo.lockPurchase(old.purchaseId);
        await price(repo,old.purchaseId,old.units,old);
        const next=await repo.transition(old,"approved",null,automatic);
        await this.inventory.returnUnits(actor,next,client);
        next.reconciliation=await this.payments.reconcileReturn(actor,next,client);
        next.ledgerEntryId=await this.ledger.postReturn(actor,next,client);
        await record(automatic?"auto_approved":"approved",old,next,automatic?["owners"]:["owners","operator"]);
        return next;
    }
}
