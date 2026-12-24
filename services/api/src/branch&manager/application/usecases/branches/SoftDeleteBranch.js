import BranchMutation, { check } from "./BranchMutation.js";

export default class SoftDeleteBranch extends BranchMutation {
    async execute(branchId, actor, reason) {
        return this.mutate(actor, branchId, "deleted", async (client, oldValues, tenant, metadata) => {
            check(!await this.branchRepository.hasPendingPurchases(branchId, actor.tenantId, client),
                409, "Resolve pending purchases before deletion");
            check(!await this.branchRepository.hasObligations(branchId, actor.tenantId, client),
                409, "Resolve outstanding branch obligations before deletion");
            check(!await this.branchRepository.hasOpenStockTransfers(branchId,actor.tenantId,client),409,"Resolve open stock transfers");
            check(!await this.branchRepository.hasPhysicalStock(branchId,actor.tenantId,client),409,"Resolve physical inventory");
            await this.corrections.withdrawBranchCorrections(actor,branchId,"deleted",client);
            metadata.discardedDrafts = await this.branchRepository.discardBranchDrafts(branchId, actor.tenantId, client);
            return this.branchRepository.softDelete(branchId, actor.tenantId, client);
        }, reason);
    }
}
