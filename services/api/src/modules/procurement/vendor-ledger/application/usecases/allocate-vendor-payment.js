import { check,fields,allocations,sum,cents } from "../../domain/vendor-payment.js";
import { validateFunds } from "./validate-vendor-payment-funds.js";

export class AllocateVendorPayment {
    async execute(ctx) {
        const {repo,old,body,record}=ctx;
        fields(body,["version","allocations"]);
        check(old.status==="approved",409,"Approved payment required");
        const items=allocations(body.allocations);
        check(items.length,400,"Allocations required");
        check(sum(items)<=cents(old.availableAdvance),409,"Insufficient advance");
        await validateFunds(ctx,{...old,amount:old.availableAdvance,allocations:items});
        const saved=await repo.save(old,"approved");
        await repo.allocate(saved,items);
        const next=await repo.find(old.id);
        await record("allocated",old,next,null,["owners"]);
        return next;
    }
}
