import { check, fields, batch } from "../../domain/purchase.js";

export class SubmitPurchase {
    async execute({repo,old,body,vendor,log,notify}) {
        fields(body,["version"]);
        check(old.status==="rejected",409,"Rejected purchase required");
        await vendor(old.vendorId);
        await repo.validateProducts(old.items);
        batch(old);
        await repo.reserve(old.id,true);
        await repo.decide(old.id,null);
        const next=await repo.save(old.id,"pending_approval");
        await log("resubmitted",old,next);
        await notify("resubmitted",next,"managers");
        await notify("resubmitted",next);
        return next;
    }
}
