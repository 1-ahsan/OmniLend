export default class NotificationController {
    constructor(list, count, read, readAll) {
        this.list = async (req, res) => {
            const data = await list.execute(req.user, req.query);
            res.json({ success: true, data });
        };
        this.count = async (req, res) => {
            const data = await count.execute(req.user);
            res.json({ success: true, data });
        };
        this.read = async (req, res) => {
            const data = await read.execute(req.user, req.params.id);
            res.json({ success: true, data });
        };
        this.readAll = async (req, res) => {
            const data = await readAll.execute(req.user);
            res.json({ success: true, data });
        };
    }
}
