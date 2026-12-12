
export class BranchController {

    constructor(
        createBranch,
        getAllBranches,
        getBranchById,
        updateBranch,
        changeBranchStatus,
        softDeleteBranch,
        getBranchOverview
    ) {
        this.createBranch = createBranch;
        this.getAllBranches = getAllBranches;
        this.getBranchById = getBranchById;
        this.updateBranch = updateBranch;
        this.changeBranchStatus = changeBranchStatus;
        this.softDeleteBranch = softDeleteBranch;
        this.getBranchOverview = getBranchOverview;
    }

    // CREATE TENANT
    create = async (req, res, next) => {
        try {
            console.log("body")
            console.log(req.body)
            const branch = await this.createBranch.execute(req.body, req.user.tenantId);

            return res.status(201).json({
                success: true,
                message: "Tenant created successfully",
                data: branch
            });

        } catch (error) {
            next(error);
        }
    };

    getAll = async (req, res, next) => {
        try {
            const tenantId = req.user.tenantId;

            const branches = await this.getAllBranches.execute(tenantId);

            return res.status(200).json({
                success: true,
                message: "Branches fetched successfully",
                data: branches
            });

        } catch (error) {
            next(error);
        }
    }

    getById = async (req, res, next) => {
        try {
            const tenantId = req.user.tenantId;
            const branchId = req.params.id;

            const branch = await this.getBranchById.execute(
                branchId,
                tenantId
            );

            return res.status(200).json({
                success: true,
                message: "Branch retrieved successfully",
                data: branch
            });

        } catch (error) {
            next(error);
        }
    };

    update = async (req, res, next) => {
        try {

            const branchId = req.params.id;
            const tenantId = req.user.tenantId;

            console.log("body")
            console.log(req.body)
            const updatedBranch = await this.updateBranch.execute(
                branchId,
                tenantId,
                req.body
            );
            

            return res.status(200).json({
                success: true,
                message: "Branch updated successfully",
                data: updatedBranch
            });

        } catch (error) {
            next(error);
        }
    };

    changeStatus = async (req, res, next) => {
        try {
            const branchId = req.params.id;
            const tenantId = req.user.tenantId;
            const status = req.params.status;

            const branch = await this.changeBranchStatus.execute(
                branchId,
                tenantId,
                status
            );

            return res.status(200).json({
                success: true,
                message: `Branch ${status} successfully`,
                data: branch
            });

        } catch (error) {
            next(error);
        }
    };

    delete = async (req, res, next) => {
        try {
            const branchId = req.params.id;
            const tenantId = req.user.tenantId;

            const branch = await this.softDeleteBranch.execute(
                branchId,
                tenantId
            );

            return res.status(200).json({
                success: true,
                message: "Branch deleted successfully",
                data: branch
            });

        } catch (error) {
            next(error);
        }
    };

    getOverview = async (req, res, next) => {
        try {

            const tenantId = req.user.tenantId;

            const overview = await this.getBranchOverview.execute(
                tenantId
            );

            return res.status(200).json({
                success: true,
                message: "Branch overview fetched successfully",
                data: overview
            });

        } catch (error) {
            next(error);
        }
    };


}
