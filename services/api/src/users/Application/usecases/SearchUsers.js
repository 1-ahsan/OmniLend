export default class SearchUsers {

    constructor(userRepository) {
        this.userRepository = userRepository;
    }

    async execute(filters) {

        if (!filters || typeof filters !== "object") {
            throw new Error("Search filters are required.");
        }

        if (!filters.tenantId) {
            throw new Error("Tenant ID is required.");
        }

        const {
            tenantId,
            roleId,
            status,
            search,
            limit = 20,
            offset = 0
        } = filters;

        if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
            throw new Error("Limit must be between 1 and 100.");
        }

        if (!Number.isInteger(offset) || offset < 0) {
            throw new Error("Offset must be zero or greater.");
        }

        return await this.userRepository.search({
            tenantId,
            roleId,
            status,
            search,
            limit,
            offset
        });
    }
}

// This supports searches such as:
// const users = await userService.searchUsers({
//     tenantId: tenant.id,
//     roleId: managerRoleId,
//     status: "active",
//     search: "manager",
//     limit: 20,
//     offset: 0
// });


// All filters are optional except tenantId.