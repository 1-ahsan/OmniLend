import { Router } from "express";
import { authorize } from "../../../../system-foundations/authorization/index.js";
import { authenticate } from "../../../../system-foundations/authentication/index.js";

class SaleController {
    constructor(service) { this.service=service; }
    handle = action => async (req,res) => {
        res.set("Cache-Control","no-store");
        const data = await this.service.execute(req.user,action,req.params.id,req.body,req.get("Idempotency-Key"));
        res.json({data});
    };
}

export function createSaleRoutes(service) {
    const controller = new SaleController(service);
    const router = Router();
    router.post("/sale-drafts/:id/approve",authenticate,authorize("sale:approve"),controller.handle("approve"));
    router.get("/sales/:id",authenticate,authorize("sale:view"),controller.handle("view"));
    router.post("/sales/:id/deliver",authenticate,authorize("sale:deliver"),controller.handle("deliver"));
    router.post("/sales/:id/cancel",authenticate,authorize("sale:cancel"),controller.handle("cancel"));
    return router;
}
