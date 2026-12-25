import { check, fields, reason } from "../../domain/purchase.js";

export class RejectPurchase {
    async execute({repo,old,body,log,notify}) {
        fields(body,["version","reason"]);
        check(old.status==="pending_approval",409,"Pending purchase required");
        await repo.decide(old.id,reason(body));
        await repo.reserve(old.id,false);
        const next=await repo.save(old.id,"rejected");
        await log("rejected",old,next,reason(body));
        await notify("rejected",next,"operator");
        return next;
    }
}
