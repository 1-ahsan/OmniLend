import BranchMutation, { check } from "./BranchMutation.js";

export default class UpdateBranch extends BranchMutation {
    async execute(branchId, actor, branchData) {
        return this.mutate(actor, branchId, "updated", client => {
            check(typeof branchData?.branchName === "string" && branchData.branchName.trim(),
                400, "Branch name required");
            return this.branchRepository.update(branchId, actor.tenantId, branchData, client);
        });
    }
}
