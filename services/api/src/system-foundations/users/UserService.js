export class UserService {

    constructor({
        lifecycle, events, repository,
        getUserById,
        searchUsers,
        deleteUser,
        permanentlyDeleteUser
    }) {
        this.lifecycle = lifecycle;
        this.events = events;
        this.repository = repository;
        this.getUserByIdUseCase = getUserById;
        this.searchUsersUseCase = searchUsers;
        this.deleteUserUseCase = deleteUser;
        this.permanentlyDeleteUser = permanentlyDeleteUser;
    }

    async createUser(userData, client, actor) {
        if (userData.roleName !== "OWNER" || actor?.accountType !== "platform_admin" || !client) {
            throw Object.assign(new Error("Authorized tenant creation required"), { statusCode: 403 });
        }
        return this.lifecycle.issue({ tenantId: userData.tenantId, id: actor.id },
            userData, null, null, client);
    }

    async createEmployeeAccount(actor, employeeId, email, client) {
        return this.lifecycle.execute(actor, employeeId, "create", email, client);
    }

    async retireLogin(actor, employeeId, client) {
        await this.deactivateAccount(actor, employeeId, client);
        await this.repository.changeLoginRole(actor.tenantId, employeeId, null, null, client);
    }

    async resetTemporaryPassword(actor, employeeId, client) {
        return this.lifecycle.execute(actor, employeeId, "reset-password", null, client);
    }

    async deactivateAccount(actor, employeeId, client) {
        return this.lifecycle.execute(actor, employeeId, "deactivate", null, client);
    }

    async reactivateAccount(actor, employeeId, client) {
        return this.lifecycle.execute(actor, employeeId, "reactivate", null, client);
    }

    async restoreEmployment(actor, row, client) {
        const account = await this.repository.accountForEmployee(actor.tenantId, row.id, client);
        if (!account) {
            if (!row.email) throw Object.assign(new Error("Login email required"), {statusCode:400});
            return this.createEmployeeAccount(actor, row.id, row.email, client);
        }
        await this.reactivateAccount(actor, row.id, client);
        return {};
    }

    async validateEmployeeAccount(employee, client) {
        const account = await this.repository.linkedAccount(employee, client);
        if (!account) throw Object.assign(new Error("Linked account unavailable"), { statusCode: 409 });
        return account;
    }

    async recordBranchChange(actor, previous, employee, client) {
        const account = await this.validateEmployeeAccount(employee, client);
        await this.events.record(actor, account.id, "branch_reassigned", employee.branch_id,
            { branchId: previous.branch_id }, { branchId: employee.branch_id, employeeId: employee.id }, client, true);
    }

    async invalidateTenantSessions(actor, tenantId, client) {
        if (actor?.accountType !== "platform_admin" || !actor.id || !tenantId) {
            throw Object.assign(new Error("Platform access required"), { statusCode: 403 });
        }
        if (client?.getTransactionStatus?.() !== "T") {
            throw new Error("Tenant session revocation requires an active transaction");
        }
        return this.repository.invalidateTenantSessions(tenantId, client);
    }

    async invalidateSessions(actor, employeeId, client) {
        return this.lifecycle.execute(actor, employeeId, "invalidate-sessions", null, client);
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