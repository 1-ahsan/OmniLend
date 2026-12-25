import { check } from "../../domain/vendor-payment.js";

export class PostPurchaseReceipt {
    async execute(repo,purchase) {
        check(purchase.status==="received" && purchase.receivedAt,409,"Receipt required");
        await repo.post(purchase,"purchase_received",purchase.totalAmount);
    }
}
