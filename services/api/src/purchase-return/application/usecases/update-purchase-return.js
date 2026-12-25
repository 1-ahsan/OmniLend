import {check,fields,selection,reason} from "../../domain/purchase-return.js";
import {price} from "./price-purchase-return.js";

export class UpdatePurchaseReturn {
    async execute({repo,old,body,record}) {
        fields(body,["version","units","reason"]);
        check(old.status==="rejected",409,"Rejected return required");
        check("reason" in body || "units" in body,400,"Return changes required");
        await repo.lockPurchase(old.purchaseId);
        const values=await price(repo,old.purchaseId,"units" in body?selection(body):old.units);
        const next=await repo.edit(old,"reason" in body?reason(body):old.reason,values);
        await record("updated",old,next,["owners"]);
        return next;
    }
}
