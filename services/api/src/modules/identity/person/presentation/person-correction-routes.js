import { Router } from "express";
import { authorize } from "../../../../system-foundations/authorization/index.js";

export function createPersonCorrectionRoutes(controller) {
    const router = Router();
    router.get("/",authorize("person_correction:view"),controller.handle("list"));
    router.get("/:id",authorize("person_correction:view"),controller.handle("get"));
    router.post("/",authorize("person_correction:create"),controller.handle("create"));
    router.patch("/:id",authorize("person_correction:update"),controller.handle("update"));
    for (const action of ["withdraw","approve","reject"]) {
        router.post("/:id/"+action,authorize("person_correction:"+action),controller.handle(action));
    }
    return router;
}
