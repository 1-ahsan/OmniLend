export default class DesignationController {
    constructor({ create, update, deactivate, reactivate, list, getById }) {
        this.create = async (req, res) => {
            const data = await create.execute(req.user, req.body);
            res.status(201).json({ success: true, data });
        };
        this.update = async (req, res) => {
            const data = await update.execute(req.user, req.params.id, req.body);
            res.json({ success: true, data });
        };
        this.deactivate = async (req, res) => {
            const data = await deactivate.execute(req.user, req.params.id, req.body);
            res.json({ success: true, data });
        };
        this.reactivate = async (req, res) => {
            const data = await reactivate.execute(req.user, req.params.id, req.body);
            res.json({ success: true, data });
        };
        this.list = async (req, res) => {
            const data = await list.execute(req.user, req.query);
            res.json({ success: true, data });
        };
        this.getById = async (req, res) => {
            const data = await getById.execute(req.user, req.params.id);
            res.json({ success: true, data });
        };
    }
}
