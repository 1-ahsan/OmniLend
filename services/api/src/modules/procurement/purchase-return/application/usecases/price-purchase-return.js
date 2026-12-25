import {calculatePrice} from "../../domain/purchase-return.js";

export async function price(repo,purchaseId,selectors,prior) {
    const units=await repo.resolve(purchaseId,selectors,prior?.status==="pending_approval"?prior.id:null);
    return calculatePrice(units,selectors,prior);
}
