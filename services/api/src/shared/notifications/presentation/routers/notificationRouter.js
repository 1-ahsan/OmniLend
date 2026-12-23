import { Router } from "express";

export function createNotificationRouter(controller, authorize) {
    const router = Router();
    router.use(authorize("notification:own"));
    router.get("/", controller.list);
    router.get("/unread-count", controller.count);
    router.patch("/read-all", controller.readAll);
    router.patch("/:id/read", controller.read);
    return router;
}
