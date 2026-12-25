export default class CalendarController {
    constructor(read, create, change, reset) {
        this.list = async (req, res) => res.json({
            success: true, data: await read.execute(req.user, req.query)
        });
        this.get = async (req, res) => res.json({
            success: true, data: await read.execute(req.user, req.query, req.params.id)
        });
        this.effective = async (req, res) => res.json({
            success: true, data: await read.execute(req.user, req.query, "effective")
        });
        this.reset = async (req, res) => res.json({
            success: true, data: await reset.execute(req.user, req.params.id, req.body)
        });
        this.current = async (req, res) => res.json({
            success: true, data: await read.execute(req.user, req.query, "current")
        });
        this.create = async (req, res) => {
            const data = await create.execute(req.user, req.body);
            res.status(201).json({ success: true, data });
        };
        this.change = async (req, res) => res.json({
            success: true, data: await change.execute(req.user, req.body, req.params.id)
        });
    }
}
