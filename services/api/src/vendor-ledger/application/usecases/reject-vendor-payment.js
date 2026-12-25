import { check,fields,reason } from "../../domain/vendor-payment.js";

export class RejectVendorPayment {
    async execute({repo,body,old,record}) {
        fields(body,["version","reason"]);
        check(old.status==="pending_approval",409,"Pending payment required");
        const why=reason(body);
        await repo.save({...old,rejectionReason:why},"rejected");
        const next=await repo.find(old.id);
        await record("rejected",old,next,why,["operator"]);
        return next;
    }
}
