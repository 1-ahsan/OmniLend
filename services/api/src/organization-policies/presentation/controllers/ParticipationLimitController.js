export default class ParticipationLimitController {
    constructor({ get, list, publish }) {
        this.effective = async (req,res) => res.json({ success: true, data: await get.execute(req.user) });
        this.history = async (req,res) => res.json({ success: true, data: await list.execute(req.user,req.query) });
        this.create = async (req,res) => res.status(201).json({
            success: true, data: await publish.execute(req.user,req.body)
        });
        this.replace = async (req,res) => res.json({
            success: true, data: await publish.execute(req.user,req.body,req.params.id)
        });
    }
}
