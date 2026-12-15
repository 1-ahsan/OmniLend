
export default class ManagerController {

    constructor(
        createManager,
        getManagerById,
        getAllManagers,
        updateManager,
        deleteManager
    ) {
        this.createManager = createManager;
        this.getManagerById = getManagerById;
        this.getAllManagers = getAllManagers;
        this.updateManager = updateManager;
        this.deleteManager = deleteManager;
    }

    // Create Manager
    create = async (req, res, next) => {
        console.log(req.body)
        try {
            const manager = await this.createManager.execute({
                ...req.body,
                branchId: req.body.branchId || null,
                tenantId: req.user.tenantId
            });

            return res.status(201).json({
                success: true,
                message: "Manager created successfully.",
                data: manager
            });

        } catch (error) {
            next(error);
        }
    };

    // Get All Managers
    getAll = async (req, res, next) => {
        try {
            const managers = await this.getAllManagers.execute(
                req.user.tenantId
            );

            return res.status(200).json({
                success: true,
                message: "Managers fetched successfully.",
                data: managers
            });

        } catch (error) {
            next(error);
        }
    };

    // Get Manager By ID
    getById = async (req, res, next) => {
        try {
            const manager = await this.getManagerById.execute(
                req.params.id,
                req.user.tenantId
            );

            return res.status(200).json({
                success: true,
                message: "Manager fetched successfully.",
                data: manager
            });

        } catch (error) {
            next(error);
        }
    };

    // Update Manager
    update = async (req, res, next) => {
        try {
            const manager = await this.updateManager.execute(
                req.params.id,
                req.user.tenantId,
                req.body
            );

            return res.status(200).json({
                success: true,
                message: "Manager updated successfully.",
                data: manager
            });

        } catch (error) {
            next(error);
        }
    };

    // Permanently Delete Manager
    delete = async (req, res, next) => {
        try {
            const manager = await this.deleteManager.execute(
                req.params.id,
                req.user.tenantId
            );

            return res.status(200).json({
                success: true,
                message: "Manager deleted successfully.",
                data: manager
            });

        } catch (error) {
            next(error);
        }
    };
}
