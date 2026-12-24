import BranchMutation, { check } from "./BranchMutation.js";

export default class ChangeBranchStatus extends BranchMutation {
    async execute(branchId, actor, status, reason) {
        check(["active", "inactive"].includes(status), 400, "Invalid branch status");
        const action = status === "active" ? "activated" : "deactivated";
        return this.mutate(actor, branchId, action, async (client, branch) => {
            if (branch.status === status) return branch;
            if (status === "inactive") {
                check(!await this.branchRepository.hasPendingPayments(branchId, actor.tenantId, client),
                    409, "Resolve pending vendor payments before deactivation");
                check(!await this.branchRepository.hasPendingPurchases(branchId, actor.tenantId, client),
                    409, "Resolve pending purchases before deactivation");
                check(!await this.branchRepository.hasObligations(branchId, actor.tenantId, client),
                    409, "Resolve pending returns and outstanding branch obligations before deactivation");
                check(!await this.branchRepository.hasOpenStockTransfers(branchId,actor.tenantId,client),409,"Resolve open stock transfers");
                await this.corrections.withdrawBranchCorrections(actor,branchId,action,client);
            }
            return this.branchRepository.updateStatus(branchId, actor.tenantId, status, client);
        }, status === "inactive" ? reason : undefined);
    }
}
