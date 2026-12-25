import { check,fields,reason,details,payment } from "../../domain/vendor-payment.js";
import { validateFunds } from "./validate-vendor-payment-funds.js";

export class UpdateVendorPayment {
    async execute(ctx) {
        const {body,old,repo,record}=ctx;
        fields(body,["version","reason",...details]);
        const why=reason(body);
        check(old.status!=="approved" && old.status!=="legacy",409,"Unapproved payment required");
        const input=payment({...old,...body});
        check(JSON.stringify(input)!==JSON.stringify(payment(old)),400,"Payment changes required");
        await validateFunds(ctx,input);
        await repo.save({...old,...input},old.status);
        const next=await repo.find(old.id);
        await record("updated",old,next,why,old.status==="rejected"?["owners"]:["owners","managers"]);
        return next;
    }
}
