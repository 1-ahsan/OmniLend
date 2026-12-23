
export default class ManagerController {

    constructor(
        createManager,
        getManagerById,
        getAllManagers,
        updateManager,
        managerLifecycle
    ) {
        this.createManager = createManager;
        this.getManagerById = getManagerById;
        this.getAllManagers = getAllManagers;
        this.updateManager = updateManager;
        this.managerLifecycle = managerLifecycle;
    }

    // Create Manager
    create = async (req, res, next) => {
        try {
            res.set("Cache-Control", "no-store");
            const manager = await this.createManager.execute({
                ...req.body,
                branchId: req.body?.branchId ?? null,
                tenantId: req.user.tenantId
            }, req.user);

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
                req.user,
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

    lifecycle = action => async (req, res) => {
        if (action === "reset-password" || action === "reactivate") res.set("Cache-Control", "no-store");
        const data = await this.managerLifecycle.execute(req.user, req.params.id, action);
        res.json({ success: true, data });
    };
}
