export default class User {
    constructor({
        id = null,
        tenantId = null,
        employeeId = null,
        email,
        passwordHash,
        accountType,
        roleId,
        status = "active",
        deletedAt = null,
        createdAt = null,
        updatedAt = null
    }) {
        this.id = id;
        this.tenantId = tenantId;
        this.employeeId = employeeId;
        this.email = email;
        if (passwordHash !== undefined) this.passwordHash = passwordHash;
        this.accountType = accountType;
        this.roleId = roleId;
        this.status = status;
        this.deletedAt = deletedAt;
        this.createdAt = createdAt;
        this.updatedAt = updatedAt;
    }
}