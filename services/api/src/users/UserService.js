export class UserService {

    constructor({
        createUser,
        getUserById,
        searchUsers,
        deleteUser,
        permanentlyDeleteUser
    }) {
        this.createUserUseCase = createUser;
        this.getUserByIdUseCase = getUserById;
        this.searchUsersUseCase = searchUsers;
        this.deleteUserUseCase = deleteUser;
        this.permanentlyDeleteUser = permanentlyDeleteUser;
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

    async deleteUser(userId, tenantId,client) {
        return await this.deleteUserUseCase.execute(
            userId,
            tenantId,
            client
        );
    }
    async permanentlyDeleteUser(employeeId, tenantId, client) {
        return await this.permanentlyDeleteUserUseCase.execute(
            employeeId,
            tenantId,
            client
        );
    }
}