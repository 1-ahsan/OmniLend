import { Router } from "express";
import { authorize } from "../../../../system-foundations/authorization/index.js";

export function createPersonRoutes(controller,corrections) {
    const router = Router();
    router.get("/",authorize("person:search"),controller.search);
    router.post("/search",authorize("person:search"),controller.byName);
    router.post("/lookup",authorize("person:lookup"),controller.lookup);
    router.get("/:id",authorize("person:view"),controller.get);
    router.get("/:id/relationships",authorize("person:view_relationships"),controller.relationships);
    router.get("/:id/correction-status",authorize("person_correction:status"),corrections.handle("status"));
    router.get("/:id/correction-preparation",authorize("person_correction:prepare_sensitive"),
        corrections.handle("prepare_sensitive"));
    return router;
}
