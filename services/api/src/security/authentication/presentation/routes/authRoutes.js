import { Router } from "express";
import { loginValidator } from "../validators/loginValidator.js";

export function createAuthRoutes(authController, authenticate, restricted) {
  const router = Router();

  router.post(
    "/login",
    loginValidator,
    authController.login
  );

  router.post("/replace-password", restricted, authController.change);
  router.post("/change-password", authenticate, authController.change);
  return router;
}