import {UserService} from './UserService.js';

import CreateUser from './Application/usecases/CreateUser.js';
import GetUserById from "./Application/usecases/GetUserById.js";
import SearchUsers from "./Application/usecases/SearchUsers.js";
import DeleteUser from "./Application/usecases/DeleteUser.js";

import PostgresUserRepository from './Infrastructure/Repositories/PostgresUserRepository.js';
import PasswordService from "./Infrastructure/Security/PasswordService.js";

import {pool} from "../config/database.js"

const postgresUserRepository = new PostgresUserRepository(pool);
const passwordService = new PasswordService();

const createUser = new CreateUser(
    postgresUserRepository,
    // authorizationService,
    passwordService
)
const getUserById = new GetUserById(
    PostgresUserRepository
)
const searchUsers = new SearchUsers(
    PostgresUserRepository
)
const deleteUser = new DeleteUser(
    PostgresUserRepository
)

export const userService = new UserService(
    {createUser,
    getUserById,
    searchUsers,
    deleteUser}
);


