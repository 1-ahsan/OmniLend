import BranchMutation, { check } from "./BranchMutation.js";

export default class ChangeBranchStatus extends BranchMutation {
    async execute(branchId, actor, status, reason) {
        check(["active", "inactive"].includes(status), 400, "Invalid branch status");
        const action = status === "active" ? "activated" : "deactivated";
        return this.mutate(actor, branchId, action, (client, branch) => {
            if (branch.status === status) return branch;
            return this.branchRepository.updateStatus(branchId, actor.tenantId, status, client);
        }, status === "inactive" ? reason : undefined);
    }
}
