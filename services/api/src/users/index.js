<<<<<<< ours
<<<<<<< ours
import UserService from './UserService';
=======
=======
>>>>>>> theirs
import { organizationPolicyService } from "../organization-policies/index.js";
import { auditLogService } from "../shared/audit-loging/index.js";
import { notificationService } from "../shared/notifications/index.js";
import { PostgresUnitOfWork } from "../config/PostgresUnitOfWork.js";
import AccountEvents from "./Application/AccountEvents.js";
import TemporaryPassword from "./Infrastructure/Security/TemporaryPassword.js";
import AccountLifecycle from "./Application/usecases/AccountLifecycle.js";
import {UserService} from './UserService.js';
>>>>>>> theirs

import CreateUser from './Application/usecases/CreateUser.js';
import GetUserById from "./Application/usecases/GetUserById.js";
import SearchUsers from "./Application/usecases/SearchUsers.js";
import DeleteUser from "./Application/usecases/DeleteUser.js";

import PostgresUserRepository from './Infrastructure/Repositories/PostgresUserRepository';
import PasswordService from "./Infrastructure/Security/PasswordService.js";

const createUser = new CreateUser(
    PostgresUserRepository,
    // authorizationService,
    PasswordService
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
<<<<<<< ours
=======
const permanentlyDeleteUser = new PermanentlyDeleteUser(
    postgresUserRepository
)
>>>>>>> theirs

export const accountPasswords = passwordService;
export const accountEvents = new AccountEvents(postgresUserRepository, auditLogService, notificationService);
const lifecycle = new AccountLifecycle(postgresUserRepository, createUser, passwordService,
    new TemporaryPassword(), accountEvents, organizationPolicyService, new PostgresUnitOfWork(pool));

export const accountPasswords = passwordService;
export const accountEvents = new AccountEvents(postgresUserRepository, auditLogService, notificationService);
const lifecycle = new AccountLifecycle(postgresUserRepository, createUser, passwordService,
    new TemporaryPassword(), accountEvents, organizationPolicyService, new PostgresUnitOfWork(pool));

export const userService = new UserService(
<<<<<<< ours
<<<<<<< ours
    createUser,
=======
    {lifecycle, events: accountEvents, repository: postgresUserRepository,
>>>>>>> theirs
=======
    {lifecycle, events: accountEvents, repository: postgresUserRepository,
>>>>>>> theirs
    getUserById,
    searchUsers,
    deleteUser
);


