import { organizationPolicyService } from "../../modules/organization-policies/index.js";
import { auditLogService } from "../../shared/audit-logging/index.js";
import { notificationService } from "../../shared/notifications/index.js";
import { PostgresUnitOfWork } from "../../config/PostgresUnitOfWork.js";
import AccountEvents from "./Application/AccountEvents.js";
import TemporaryPassword from "./Infrastructure/Security/TemporaryPassword.js";
import AccountLifecycle from "./Application/usecases/AccountLifecycle.js";
import {UserService} from './UserService.js';

import CreateUser from './Application/usecases/CreateUser.js';
import GetUserById from "./Application/usecases/GetUserById.js";
import SearchUsers from "./Application/usecases/SearchUsers.js";
import DeleteUser from "./Application/usecases/DeleteUser.js";
import PermanentlyDeleteUser from './Application/usecases/PermanentlyDeleteUser.js';

import PostgresUserRepository from './Infrastructure/Repositories/PostgresUserRepository.js';
import PasswordService from "./Infrastructure/Security/PasswordService.js";

import {pool} from "../../config/database.js"

const postgresUserRepository = new PostgresUserRepository(pool);
const passwordService = new PasswordService();

const createUser = new CreateUser(
    postgresUserRepository,
    // authorizationService,
    passwordService
)
const getUserById = new GetUserById(
    postgresUserRepository
)
const searchUsers = new SearchUsers(
    postgresUserRepository
)
const deleteUser = new DeleteUser(
    postgresUserRepository
)
const permanentlyDeleteUser = new PermanentlyDeleteUser(
    postgresUserRepository
)

export const accountPasswords = passwordService;
export const accountEvents = new AccountEvents(postgresUserRepository, auditLogService, notificationService);
const lifecycle = new AccountLifecycle(postgresUserRepository, createUser, passwordService,
    new TemporaryPassword(), accountEvents, organizationPolicyService, new PostgresUnitOfWork(pool));

export const userService = new UserService(
    {lifecycle, events: accountEvents, repository: postgresUserRepository,
    getUserById,
    searchUsers,
    deleteUser,
    permanentlyDeleteUser}
);


