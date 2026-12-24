import {check,fields,reason} from "../../domain/purchase-return.js";

export class RejectPurchaseReturn {
    async execute({repo,old,body,record}) {
        fields(body,["version","reason"]);
        check(old.status==="pending_approval",409,"Pending return required");
        const next=await repo.transition(old,"rejected",reason(body));
        await repo.release(next);
        await record("rejected",old,next,["owners","operator"]);
        return next;
    }
}
