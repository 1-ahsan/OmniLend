
import {Branch} from "../../../domain/entities/Branch.js";
import { getPackageConfig } from "../../../../config/packageConfig.js";

export class CreateBranch {
    constructor(
        tenantService,
        unitOfWork,
        branchRepository
    ) {
        this.tenantService = tenantService;
        this.unitOfWork = unitOfWork;
        this.branchRepository = branchRepository;
    }

    async execute(branchData, tenantId) {

        return await this.unitOfWork.execute(async (client) => {

            console.log("runing")
            // 1. Retrieve and lock tenant.
            const tenant =
                await this.tenantService.getTenantDetails(
                    tenantId,
                    // client
                );

            if (!tenant) {
                const error = new Error("Tenant not found");
                error.statusCode = 404;
                throw error;
            }
            console.log(tenant)

            // 2. Retrieve package configuration.
            const packageConfig =
                getPackageConfig(tenant.packageType);

            if (!packageConfig) {
                const error = new Error(
                    "Invalid or unsupported tenant package"
                );
                error.statusCode = 400;
                throw error;
            }

            // 3. Count existing branches.
            const currentBranchCount =
                await this.branchRepository.countByTenantId(
                    tenantId,
                    client
                );

            // 4. Check branch limit.
            if (
                currentBranchCount >= packageConfig.maxBranches
            ) {
                const error = new Error(
                    "Your subscription package has reached its branch limit"
                );
                error.statusCode = 403;
                throw error;
            }

            // 5. Create branch entity.
            const branch = new Branch({
                ...branchData,
                tenantId
            });

            console.log("branch")
            console.log(branch)

            // 6. Save branch.
            return await this.branchRepository.create(
                branch,
                client
            );
        });
    }
}
