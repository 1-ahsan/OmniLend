import { difference } from "../../../purchase/domain/purchase.js";

export class PostPurchaseAdjustment {
    async execute(repo,old,next) {
        if (old.totalAmount!==next.totalAmount) {
            await repo.post(next,"purchase_adjustment",difference(old.totalAmount,next.totalAmount));
        }
    }
}
