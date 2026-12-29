import { Router } from "express";
import { authorize } from "../../../../system-foundations/authorization/index.js";
import { authenticate } from "../../../../system-foundations/authentication/index.js";

class SaleController {
    constructor(service) { this.service=service; }
    handle = action => async (req,res) => {
        res.set("Cache-Control","no-store");
        const input = action==="view" || action==="list" ? req.query : req.body;
        const data = await this.service.execute(req.user,action,req.params.id,input,req.get("Idempotency-Key"));
        res.json(action==="list" ? data : {data});
    };
}

export function createSaleRoutes(service) {
    const controller = new SaleController(service);
    const router = Router();
    router.post("/sale-drafts/:id/approve",authenticate,authorize("sale:approve"),controller.handle("approve"));
    router.get("/sales",authenticate,authorize("sale:view"),controller.handle("list"));
    router.get("/sales/:id",authenticate,authorize("sale:view"),controller.handle("view"));
    router.post("/sales/:id/deliver",authenticate,authorize("sale:deliver"),controller.handle("deliver"));
    router.post("/sales/:id/cancel",authenticate,authorize("sale:cancel"),controller.handle("cancel"));
    router.post("/sales/:id/reassign",authenticate,authorize("sale:reassign"),controller.handle("reassign"));
    for (const path of ["/recovery-agents","/recovery-agents/overdue-installments"]) {
        router.get(path,authenticate,authorize("sale:view"),async (req,res)=>{
            res.set("Cache-Control","no-store");
            res.json(await service.recovery(req.user,path.endsWith("installments"),req.query));
        });
    }
    return router;
}
