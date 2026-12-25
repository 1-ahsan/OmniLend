export class User {
  constructor({
    id,
    tenant_id,
    employee_id,
    full_name,
    designation,
    email,
    password_hash,
    account_type,
    status,
    role, branch_id, token_version, must_change_password, last_login_at,}) {
    this.id = id;
    this.tenantId = tenant_id;
    this.employeeId = employee_id;
    this.fullName = full_name ?? null;
    this.designation = designation ?? null;
    this.email = email;
    this.passwordHash = password_hash;
    this.accountType = account_type;
    this.status = status;
    this.role = role;
    this.branchId = branch_id ?? null;
    this.tokenVersion = token_version;
    this.mustChangePassword = must_change_password;
    this.lastLoginAt = last_login_at;
  }

  identity() {
    return { id: this.id, tenantId: this.tenantId, employeeId: this.employeeId,
      accountType: this.accountType, branchId: this.branchId, role: this.role,
      mustChangePassword: this.mustChangePassword };
  }

  isActive() {
    return this.status === "active";
  }

  isPlatformAdmin() {
    return this.accountType === "platform_admin";
  }

  isTenantUser() {
    return this.accountType === "tenant_user";
  }
}