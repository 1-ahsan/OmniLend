import { authorizationService } from "../authorization/index.js";
import { pool } from "../../config/database.js";
import { PostgresUnitOfWork } from "../../config/PostgresUnitOfWork.js";
import { accountEvents, accountPasswords } from "../users/index.js";
import { GetSelfProfile } from "./application/use-cases/GetSelfProfile.js";
import { ChangePassword } from "./application/use-cases/ChangePassword.js";
import { PostgresAuthRepository } from "./infrastructure/repositories/PostgresAuthRepository.js";

import { PasswordService } from "./infrastructure/security/PasswordService.js";

import { TokenService } from "./infrastructure/security/TokenService.js";

import { LoginUser } from "./application/use-cases/LoginUser.js";

import { AuthController } from "./presentation/controllers/AuthController.js";

import { createAuthRoutes } from "./presentation/routes/authRoutes.js";

import { authenticateToken } from "./presentation/middlewares/TokenVerification.js"


// Infrastructure
const authRepository = new PostgresAuthRepository();

const passwordService = new PasswordService();

const tokenService = new TokenService();


// Application
const loginUser = new LoginUser({
  authRepository,
  passwordService,
  tokenService,
  authorizationService,
});


// Presentation
const changePassword = new ChangePassword(authRepository, accountPasswords, tokenService,
  new PostgresUnitOfWork(pool), accountEvents, authorizationService);
const authController = new AuthController(loginUser, changePassword, new GetSelfProfile(authRepository, authorizationService));


export const authenticate = authenticateToken(tokenService, authRepository);
export const authenticateCashCancellation = authenticateToken(tokenService, authRepository, false, "cancel");
export const authenticateCashPosting = authenticateToken(tokenService, authRepository, false, "post");
const restricted = authenticateToken(tokenService, authRepository, true);
export const authRoutes = createAuthRoutes(authController, authenticate, restricted);
