import { validateFunding } from "../../domain/vendor-payment.js";

export async function validateFunds(ctx,next,previous=[]) {
    const {repo,actor,client,vendors}=ctx;
    const balances=await repo.lockPurchases(next,previous);
    const vendor=await vendors.forSettlement(actor,next.vendorId,client);
    return validateFunding(next,previous,balances,vendor,ctx.old);
}
