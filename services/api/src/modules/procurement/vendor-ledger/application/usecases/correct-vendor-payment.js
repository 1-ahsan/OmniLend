import { check,fields,reason,details,payment } from "../../domain/vendor-payment.js";
import { validateFunds } from "./validate-vendor-payment-funds.js";

export class CorrectVendorPayment {
    async execute(ctx) {
        const {old,body,repo,ledger,record}=ctx;
        fields(body,["version","reason",...details]);
        const why=reason(body);
        check(old.status==="approved",409,"Approved payment required");
        const input=payment({...old,...body});
        const changed=JSON.stringify(input.allocations)!==JSON.stringify(old.allocations);
        check(JSON.stringify(input)!==JSON.stringify(payment(old)),400,"Correction must change payment");
        await validateFunds(ctx,input,old.allocations);
        const saved=await repo.save({...old,...input},"approved");
        if (changed) await repo.reverseAllocations(saved);
        if (old.amount!==saved.amount || old.paymentDate!==saved.paymentDate) {
            await ledger.reverse(saved);
            await ledger.post(saved,"payment_replacement","-"+saved.amount);
        }
        if (changed) await repo.allocate(saved,input.allocations);
        const next=await repo.find(old.id);
        await repo.correction(old,next,why);
        await record("corrected",old,next,why,["owners"]);
        return next;
    }
}
