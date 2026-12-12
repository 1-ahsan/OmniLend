import { Router } from "express";

import {authenticate} from "../../../security/authentication/index.js"
// import {authorize} from "../../../security/authorization/index.js"

export function createTenantRoutes(controller) {
  const router = Router();

//   router.use(authenticate)

  router.get(
      "/overview",
      authenticate,
      // Your branch:view authorization middleware
      controller.getOverview
  );
  router.post("/", 
    authenticate,
    // requirePermission("branch:create"),
    controller.create);
  router.get("/",
    authenticate,
    // requirePermission("branch:view"),
    controller.getAll);
  router.get("/:id",authenticate, controller.getById);
  router.put("/:id", authenticate, controller.update);
  router.patch(
      "/:id/:status",
      authenticate,
      // Your branch:update authorization middleware
      controller.changeStatus
  );
  router.delete(
      "/:id",
      authenticate,
      // Your branch:delete authorization middleware
      controller.delete
  );
  

  return router;
}