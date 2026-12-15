export default class DeleteUser {

    constructor(userRepository) {
        this.userRepository = userRepository;
    }

    async execute(userId, tenantId,client=null) {

        if (!userId) {
            throw new Error("User ID is required.");
        }

        if (!tenantId) {
            throw new Error("Tenant ID is required.");
        }

        const deletedUser = await this.userRepository.softDelete(
            userId,
            tenantId,
            client
        );

        if (!deletedUser) {
            throw new Error("User not found or already deleted.");
        }

        return deletedUser;
    }
}