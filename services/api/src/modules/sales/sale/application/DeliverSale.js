import { createHash } from "node:crypto";
import { check,fields } from "../../../identity/person/domain/Person.js";
import { parseMoney,subtract } from "../../../../shared/money.js";
import { paymentRanges } from "../../quotation/domain/quotation.js";

export class DeliverSale {
    async operatorRequest(repo,sale,body,key) {
        fields(body===undefined ? {} : body,[]);
        check(typeof key==="string" && /^[!-~]{1,100}$/.test(key),400,"Idempotency-Key required");
        check(sale.downPaymentDue==="0.00",409,"Delivery requires confirmed upfront collection");
        const hash = createHash("sha256").update(key).digest();
        const existing = await repo.deliveryForKey(hash);
        check(!existing || existing===sale.id,409,"Idempotency key conflict");
        return {hash,replay:existing===sale.id};
    }

    receipt(sale) {
        return {id:sale.id,deliveredAt:sale.deliveredAt,deliveredBy:sale.deliveredBy};
    }

    async execute({repo},sale,hash=null) {
        check(sale.status==="approved" && !sale.deliveredAt && sale.awaitingDelivery,
            409,"Sale cannot be delivered");
        const due = parseMoney(sale.downPaymentDue,14);
        check(hash ? due===0n && !sale.hasPendingReceipts && sale.effectiveTotal==="0.00"
            : due>0n && sale.effectiveDownPayment===sale.downPaymentDue,
            409,"Delivery requirements not met");
        return this.issue(repo,sale,hash);
    }

    async issue(repo,sale,hash) {
        const due = parseMoney(sale.downPaymentDue,14);
        const balance = subtract(parseMoney(sale.totalAmount,14),due,14);
        const day = sale.policySnapshot.approval.dueDay;
        check(Number.isInteger(day) && day>=1 && day<=31,409,"Invalid approved due day");
        const ranges = paymentRanges(balance,sale.months);
        await repo.issue(sale.id,hash,ranges);
        return repo.lock(sale.id);
    }
}
