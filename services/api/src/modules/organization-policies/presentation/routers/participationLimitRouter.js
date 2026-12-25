import { Router } from "express";

export function createParticipationLimitRouter(controller, authorize) {
    const router = Router();
    const view = authorize("participation-limit:view");
    const manage = authorize("participation-limit:manage");
    router.get("/effective", view, controller.effective);
    router.get("/", view, controller.history);
    router.post("/", manage, controller.create);
    router.put("/:id", manage, controller.replace);
    return router;
}
