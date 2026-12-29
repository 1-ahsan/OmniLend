import { Router } from "express";

class SaleApprovalPolicyController {
    constructor(get, set) {
        this.read = async (req, res) => res.json({ success: true, data: await get.execute(req.user) });
        this.update = async (req, res) => res.json({ success: true, data: await set.execute(req.user, req.body) });
    }
}

export function createSaleApprovalPolicyRouter(get, set, authorize) {
    const controller = new SaleApprovalPolicyController(get, set);
    return Router().get("/", authorize("sale-policy:view"), controller.read)
        .put("/", authorize("sale-policy:manage"), controller.update);
}
