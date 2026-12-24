import {check,cents,money} from "../../domain/vendor-payment.js";

export class ReconcilePurchaseReturnAllocations {
    async execute(repo,doc) {
        const {obligation,outstanding}=await repo.returnBalance(doc);
        const before=cents(obligation), allocated=before-cents(outstanding), after=before-cents(doc.totalAmount);
        check(after>=0n && allocated>=0n && allocated<=before,409,"Invalid purchase balance");
        const excess=allocated>after?allocated-after:0n;
        const changes=[];
        if (excess) {
            let remaining=excess;
            const versions=new Map();
            for (const row of await repo.returnAllocations(doc)) {
                const amount=cents(row.amount);
                const released=amount<remaining?amount:remaining;
                if (!versions.has(row.vendor_payment_id)) {
                    versions.set(row.vendor_payment_id,await repo.advanceVersion(doc,row.vendor_payment_id));
                }
                const version=versions.get(row.vendor_payment_id);
                const replacement=money(amount-released);
                const entries=await repo.releaseAllocation(doc,row,version,replacement);
                changes.push({paymentId:row.vendor_payment_id,allocationId:row.id,version,
                    previousAmount:row.amount,newAmount:replacement,released:money(released),...entries});
                remaining-=released;
                if (!remaining) break;
            }
            check(remaining===0n,409,"Incomplete allocation reconciliation");
        }
        return {previousObligation:obligation,newObligation:money(after),previousAllocated:money(allocated),
            newAllocated:money(allocated-excess),releasedAdvance:money(excess),
            outstanding:money(after-allocated+excess),changes};
    }
}
