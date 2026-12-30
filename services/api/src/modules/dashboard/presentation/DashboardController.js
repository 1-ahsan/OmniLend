export class DashboardController {
    constructor(getDashboard) {
        this.getDashboard = getDashboard;
    }

    get = async (req, res) => {
        res.set("Cache-Control", "no-store");
        res.json(await this.getDashboard.execute(req.user));
    };
}
