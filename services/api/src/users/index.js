import UserService from './UserService';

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
    PostgresUserRepository
)
const searchUsers = new SearchUsers(
    PostgresUserRepository
)
const deleteUser = new DeleteUser(
    PostgresUserRepository
)

export const userService = new UserService(
    createUser,
    getUserById,
    searchUsers,
    deleteUser
);


