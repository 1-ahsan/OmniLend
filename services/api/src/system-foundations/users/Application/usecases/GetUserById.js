export default class GetUserById {

    constructor(userRepository) {
        this.userRepository = userRepository;
    }

    async execute(userId, tenantId) {

        if (!userId) {
            throw new Error("User ID is required.");
        }

        if (!tenantId) {
            throw new Error("Tenant ID is required.");
        }

        const user = await this.userRepository.findById(
            userId,
            tenantId
        );

        if (!user) {
            throw new Error("User not found.");
        }

        return user;
    }
}