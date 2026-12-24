import BranchMutation, { check } from "./BranchMutation.js";

export default class SoftDeleteBranch extends BranchMutation {
    async execute(branchId, actor, reason) {
        return this.mutate(actor, branchId, "deleted", async client => {
            check(!await this.branchRepository.hasPendingPurchases(branchId, actor.tenantId, client),
                409, "Resolve pending purchases before deletion");
            check(!await this.branchRepository.hasObligations(branchId, actor.tenantId, client),
                409, "Resolve outstanding branch obligations before deletion");
            return this.branchRepository.softDelete(branchId, actor.tenantId, client);
        }, reason);
    }
}
