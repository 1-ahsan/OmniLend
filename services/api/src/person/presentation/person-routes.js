import { Router } from "express";
import { authorize } from "../../security/authorization/index.js";

export function createPersonRoutes(controller) {
    const router = Router();
    router.get("/",authorize("person:search"),controller.search);
    router.post("/search",authorize("person:search"),controller.byName);
    router.post("/lookup",authorize("person:lookup"),controller.lookup);
    router.get("/:id",authorize("person:view"),controller.get);
    router.get("/:id/relationships",authorize("person:view_relationships"),controller.relationships);
    return router;
}
