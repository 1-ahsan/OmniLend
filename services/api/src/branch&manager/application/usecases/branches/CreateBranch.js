import { Branch } from "../../../domain/entities/Branch.js";
import { getPackageConfig } from "../../../../config/packageConfig.js";
import BranchMutation, { check } from "./BranchMutation.js";

export class CreateBranch extends BranchMutation {
    async execute(branchData, actor) {
        const { tenantId } = actor;
        check(typeof branchData?.branchName === "string" && branchData.branchName.trim() &&
            typeof branchData.code === "string" && branchData.code.trim(), 400, "Branch name and code required");
        return this.mutate(actor, null, "created", async (client, old, tenant) => {
            const config = getPackageConfig(tenant.package_type);
            check(config, 400, "Invalid or unsupported tenant package");
            const count = await this.branchRepository.countByTenantId(tenantId, client);
            const duplicate = "Branch code already exists";
            if (count >= config.maxBranches) {
                check(!await this.branchRepository.codeExists(tenantId, branchData.code, client), 409, duplicate);
            }
            check(count < config.maxBranches, 403, "Your subscription package has reached its branch limit");
            const branch = await this.branchRepository.create(new Branch({ ...branchData, tenantId }), client);
            check(branch, 409, duplicate);
            return branch;
        });
    }
}
