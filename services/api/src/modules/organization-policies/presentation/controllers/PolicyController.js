export default class PolicyController {
    constructor({ list, applicable, get, publish, remove, reset }) {
        this.list = async (req, res) => res.json({
            success: true, data: await list.execute(req.user, req.query)
        });
        this.effective = async (req, res) => res.json({
            success: true, data: await applicable.effective(req.user, req.query)
        });
        this.reset = async (req, res) => res.json({
            success: true, data: await reset.execute(req.user, req.params.id, req.body)
        });
        this.applicable = async (req, res) => res.json({
            success: true, data: await applicable.execute(req.user, req.params.scope, req.query)
        });
        this.get = async (req, res) => res.json({
            success: true, data: await get.execute(req.user, req.params.id)
        });
        this.create = async (req, res) => {
            const data = await publish.execute(req.user, req.body);
            res.status(201).json({ success: true, data });
        };
        this.update = async (req, res) => res.json({
            success: true, data: await publish.execute(req.user, req.body, req.params.id)
        });
        this.remove = async (req, res) => res.json({
            success: true, data: await remove.execute(req.user, req.params.id, {}, true)
        });
    }
}
