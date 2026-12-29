import { Router } from "express";
import { authorize } from "../../../../system-foundations/authorization/index.js";

export class SaleDraftController {
    constructor(service) { this.service = service; }

    handle = (action,commercial=false) => async (req,res) => {
        if (commercial) res.set("Cache-Control","no-store");
        const data = await this.service.execute(req.user,{action,commercial,id:req.params.id,body:req.body,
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
    router.get("/:id/commercial",authorize("sale_draft:view"),controller.handle("view",true));
    router.put("/:id/commercial",authorize("sale_draft:update"),controller.handle("update",true));
    return router;
}
