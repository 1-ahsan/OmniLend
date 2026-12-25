import { createHash } from "node:crypto";
import { check,fields,details,payment } from "../../domain/vendor-payment.js";
import { validateFunds } from "./validate-vendor-payment-funds.js";

export class CreateVendorPayment {
    constructor(approve) { this.approve=approve; }

    async execute(ctx) {
        const {body,key,repo,actor,record}=ctx;
        fields(body,["vendorId",...details]);
        check(typeof key==="string" && /^[!-~]{1,100}$/.test(key),400,"Idempotency-Key required");
        const hash=createHash("sha256").update(JSON.stringify(body)).digest("hex");
        const automatic=actor.role==="MANAGER";
        if (automatic) await repo.authorize("vendor_payment:approve");
        const replay=await repo.replay(key,hash);
        if (replay) return automatic?{...replay,approvalMode:"automatic"}:replay;
        const input=payment(body);
        await validateFunds(ctx,input);
        const pending=await repo.create(input,key,hash);
        await record("created",null,pending,null,automatic?[]:["managers"]);
        return automatic?this.approve.execute({...ctx,old:pending},true):pending;
    }
}
