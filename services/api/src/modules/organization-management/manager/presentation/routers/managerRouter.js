
import { Router } from "express";
import { authorize } from "../../../../../system-foundations/authorization/index.js";

export const createManagerRoutes = (managerController) => {

    const router = Router();

    router.use((req, res, next) => {
        if (req.user.accountType !== "tenant_owner") return res.status(403).json({ message: "Owner required" });
        next();
    });
    router.param("id", (req, res, next, value) => {
        if (!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value)) {
            return res.status(400).json({ message: "Invalid manager ID" });
        }
        next();
    });

    // Create Manager
    router.post(
        "/",
        authorize("manager:create"),
        managerController.create
    );

    // Get All Managers
    router.get(
        "/",
        authorize("manager:view"),
        managerController.getAll
    );

    // Get Manager By ID
    router.get(
        "/:id",
        authorize("manager:view"),
        managerController.getById
    );

    // Update Manager
    router.put(
        "/:id",
        authorize("manager:update"),
        managerController.update
    );

    for (const action of ["reset-password", "deactivate", "reactivate"]) {
        router.patch("/:id/" + action, authorize("manager:" + action), managerController.lifecycle(action));
    }
    return router;
};
