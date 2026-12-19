export default class BonusPolicyController {
    constructor({ list, get, applicable, publish, discontinue }) {
        this.list = async (req, res) => res.json({
            success: true, data: await list.execute(req.user, req.query)
        });
        this.get = async (req, res) => res.json({
            success: true, data: await get.execute(req.user, req.params.id)
        });
        this.applicable = async (req, res) => res.json({
            success: true, data: await applicable.execute(req.user, req.params.designationId, req.query)
        });
        this.create = async (req, res) => {
            const data = await publish.execute(req.user, req.body);
            res.status(201).json({ success: true, data });
        };
        this.update = async (req, res) => res.json({
            success: true, data: await publish.execute(req.user, req.body, req.params.id)
        });
        this.discontinue = async (req, res) => res.json({
            success: true, data: await discontinue.execute(req.user, req.params.id, req.body)
        });
    }
}
