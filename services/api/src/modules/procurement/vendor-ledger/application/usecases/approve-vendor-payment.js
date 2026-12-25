import { check,fields } from "../../domain/vendor-payment.js";
import { validateFunds } from "./validate-vendor-payment-funds.js";

export class ApproveVendorPayment {
    async execute(ctx,automatic=false) {
        const {repo,ledger,old,body,record}=ctx;
        if (!automatic) fields(body,["version"]);
        check(old.status==="pending_approval",409,"Pending payment required");
        await validateFunds(ctx,old);
        const approved=await repo.save(old,"approved",automatic);
        await ledger.post(approved,"payment_approved","-"+approved.amount);
        await repo.allocate(approved,approved.allocations);
        const next=await repo.find(old.id);
        await record(automatic?"auto_approved":"approved",old,next,null,automatic?["owners"]:["owners","operator"]);
        return {...next,approvalMode:automatic?"automatic":"manual"};
    }
}
