import { Router } from "express";

import {authenticate} from "../../../../../system-foundations/authentication/index.js"
import {authorize} from "../../../../../system-foundations/authorization/index.js"

export function createTenantRoutes(controller) {
  const router = Router();

  router.use(authenticate);
  router.use((req, res, next) => {
    if (req.user.accountType !== "platform_admin") {
      return res.status(403).json({ message: "Platform access required" });
    }
    next();
  });

  router.get("/overview",authorize("tenant:overview"),controller.getOverview)
  router.post("/",authorize("tenant:create"), controller.create);
  router.get("/",authorize("tenant:view"),controller.getAll);
  router.get("/:id",authorize("tenant:view"), controller.getById);
  router.put("/:id",authorize("tenant:update"),controller.update);
  router.delete("/:id",authorize("tenant:delete"),controller.delete);
  router.patch("/:id/suspend",authorize("tenant:suspend"),controller.suspend);
  router.patch("/:id/activate",authorize("tenant:activate"),controller.activate);
  router.patch("/:id/payment",authorize("tenant:payment"),controller.payment)


  return router;
}