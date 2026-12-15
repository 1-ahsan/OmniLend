
import { Router } from "express";
import {authenticate} from "../../../security/authentication/index.js"
// import { requirePermission } from "../../../auth/presentation/middlewares/requirePermission.js";

export const createManagerRoutes = (managerController) => {

    const router = Router();

    router.use(authenticate);

    // Create Manager
    router.post(
        "/",
        // requirePermission("manager:create"),
        managerController.create
    );

    // Get All Managers
    router.get(
        "/",
        // requirePermission("manager:view"),
        managerController.getAll
    );

    // Get Manager By ID
    router.get(
        "/:id",
        // requirePermission("manager:view"),
        managerController.getById
    );

    // Update Manager
    router.put(
        "/:id",
        // requirePermission("manager:update"),
        managerController.update
    );

    // Permanently Delete Manager
    router.delete(
        "/:id",
        // requirePermission("manager:delete"),
        managerController.delete
    );

    return router;
};
