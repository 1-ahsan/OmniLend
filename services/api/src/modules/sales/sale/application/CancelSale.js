import { check,fields } from "../../../identity/person/domain/Person.js";

export class CancelSale {
    async execute({repo},sale,body) {
        fields(body,["reason"]);
        const reason = typeof body.reason==="string" && body.reason.trim();
        check(reason && reason.length<=500 && !reason.includes("\0"),400,"Cancellation reason required");
        check(sale.status==="approved" && sale.awaitingDelivery,409,"Sale no longer cancellable");
        check(!sale.hasPendingReceipts,409,"Resolve pending receipts first");
        check(sale.effectiveTotal==="0.00",409,"Confirmed collection prevents cancellation");
        await repo.cancel(sale.id,reason);
        return repo.lock(sale.id);
    }
}
