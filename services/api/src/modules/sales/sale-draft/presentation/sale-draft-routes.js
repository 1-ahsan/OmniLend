import { Router } from "express";
import { authorize } from "../../../../system-foundations/authorization/index.js";

export class SaleDraftController {
    constructor(service) { this.service = service; }

    handle = action => async (req,res) => {
        const data = await this.service.execute(req.user,{action,id:req.params.id,body:req.body,
            query:req.query,key:req.get("Idempotency-Key")});
        if (action==="discard") return res.status(204).end();
        res.status(action==="create" ? 201 : 200).json({data});
    };
}

export function createSaleDraftRoutes(controller) {
    const router = Router();
    router.get("/",authorize("sale_draft:view"),controller.handle("view"));
    router.get("/:id",authorize("sale_draft:view"),controller.handle("view"));
    router.post("/",authorize("sale_draft:create"),controller.handle("create"));
    router.put("/:id",authorize("sale_draft:update"),controller.handle("update"));
    router.delete("/:id",authorize("sale_draft:discard"),controller.handle("discard"));
    return router;
}
