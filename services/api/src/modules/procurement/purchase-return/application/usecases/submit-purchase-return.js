import {check,fields} from "../../domain/purchase-return.js";
import {price} from "./price-purchase-return.js";

export class SubmitPurchaseReturn {
    async execute({repo,old,body,record}) {
        fields(body,["version"]);
        check(old.status==="rejected",409,"Rejected return required");
        await repo.lockPurchase(old.purchaseId);
        await price(repo,old.purchaseId,old.units,old);
        const next=await repo.transition(old,"pending_approval");
        await repo.claim(next);
        await record("submitted",old,next,["owners","managers"]);
        return next;
    }
}
