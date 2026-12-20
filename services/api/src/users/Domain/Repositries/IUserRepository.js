export default class IUserRepository {

    async create(user) {
        throw new Error("Method 'create()' must be implemented.");
    }

    async findById(userId, tenantId) {
        throw new Error("Method 'findById()' must be implemented.");
    }

    async search(filters) {
        throw new Error("Method 'search()' must be implemented.");
    }

    async softDelete(userId, tenantId) {
        throw new Error("Method 'softDelete()' must be implemented.");
    }
}