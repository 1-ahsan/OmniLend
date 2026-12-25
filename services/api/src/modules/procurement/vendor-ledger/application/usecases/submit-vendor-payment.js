import { check,fields } from "../../domain/vendor-payment.js";
import { validateFunds } from "./validate-vendor-payment-funds.js";

export class SubmitVendorPayment {
    async execute(ctx) {
        const {repo,body,old,record}=ctx;
        fields(body,["version"]);
        check(old.status==="rejected",409,"Rejected payment required");
        await validateFunds(ctx,old);
        await repo.save(old,"pending_approval");
        const next=await repo.find(old.id);
        await record("submitted",old,next,null,["managers","owners"]);
        return next;
    }
}
