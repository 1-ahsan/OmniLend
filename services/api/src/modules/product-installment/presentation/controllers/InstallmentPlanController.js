export default class InstallmentPlanController {
    constructor(service, isPlanDeletionConflict) {
        this.service = service;
        this.isPlanDeletionConflict = isPlanDeletionConflict;
    }

    handle = action => async (req, res, next) => {
        try {
            const data = await this.service.execute(action, {
                user: req.user,
                id: req.params.productId ?? req.params.id,
                body: req.body,
                filters: req.query
            });
            if (data.copiedFrom) {
                return res.status(201).json({
                    success: true,
                    message: "Original plan preserved. A new pending plan was created.",
                    data
                });
            }
            const statusCode = action === "create" ? 201 : 200;
            return res.status(statusCode).json({ success: true, data });
        } catch (error) {
            if (this.isPlanDeletionConflict(action, error)) {
                return res.status(409).json({ success: false, message: "Plan is in use." });
            }
            next(error);
        }
    };
}
