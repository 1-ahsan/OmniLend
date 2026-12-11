export class UserService {

    constructor({
        createUser,
        getUserById,
        searchUsers,
        deleteUser
    }) {
        this.createUserUseCase = createUser;
        this.getUserByIdUseCase = getUserById;
        this.searchUsersUseCase = searchUsers;
        this.deleteUserUseCase = deleteUser;
    }

    async createUser(userData,client) {
        return await this.createUserUseCase.execute(userData,client);
    }

    async getUserById(userId, tenantId) {
        return await this.getUserByIdUseCase.execute(
            userId,
            tenantId
        );
    }

    async searchUsers(filters) {
        return await this.searchUsersUseCase.execute(filters);
    }

    async deleteUser(userId, tenantId) {
        return await this.deleteUserUseCase.execute(
            userId,
            tenantId
        );
    }
}