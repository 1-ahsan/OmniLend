import BranchValidator from "../../validators/BranchValidator.js";
import BranchMutation from "./BranchMutation.js";

export default class UpdateBranch extends BranchMutation {
    async execute(branchId, actor, branchData) {
        return this.mutate(actor, branchId, "updated", (client, old) => {
            const changes = BranchValidator.validate(branchData, { partial: true });
            return this.branchRepository.update(branchId, actor.tenantId, {
                branchName: old.branch_name,
                branchPhone: old.branch_phone,
                branchAddress: old.branch_address,
                region: old.region,
                openingDate: old.opening_date,
                ...changes
            }, client);
        });
    }
}
