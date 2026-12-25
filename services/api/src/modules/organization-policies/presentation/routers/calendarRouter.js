import { Router } from "express";

export function createCalendarRouter(resource, controller, authorize) {
    const router = Router();
    const view = authorize(resource + ":view");
    const manage = authorize(resource + ":manage");
    router.get("/", view, controller.list);
    if (resource === "attendance-policy") {
        router.get("/current", view, controller.current);
        router.get("/effective", view, controller.effective);
        router.patch("/:id/reset", manage, controller.reset);
    }
    router.get("/:id", view, controller.get);
    router.post("/", manage, controller.create);
    if (resource === "holiday") router.patch("/:id/cancel", manage, controller.change);
    else router.put("/:id", manage, controller.change);
    return router;
}
