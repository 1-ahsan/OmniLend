import { Router } from "express";

// import {authenticate} from "../../../security/authentication/index.js"
// import {authorize} from "../../../security/authorization/index.js"

export function createTenantRoutes(controller) {
  const router = Router();

//   router.use(authenticate)

  router.post("/", controller.create)


  return router;
}