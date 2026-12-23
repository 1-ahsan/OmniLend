export default class PermanentlyDeleteUser {

    constructor(userRepository) {
        this.userRepository = userRepository;
    }

    async execute(employeeId, tenantId, client = null) {

        if (!employeeId) {
            throw new Error("Employee ID is required.");
        }

        if (!tenantId) {
            throw new Error("Tenant ID is required.");
        }

        const deletedUser = await this.userRepository.permanentlyDeleteByEmployeeId(
            employeeId,
            tenantId,
            client
        );

        if (!deletedUser) {
            throw new Error("User account not found.");
        }

        return deletedUser;
    }
}