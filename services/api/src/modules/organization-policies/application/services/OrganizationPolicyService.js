import { sources, systemBonus, systemAttendance, systemManagerLimit, systemSalary } from "../../domain/entities/PolicyDefaults.js";
import BonusPolicy from "../../domain/entities/BonusPolicy.js";
import { bonusInput } from "../validators/BonusValidator.js";
import AttendancePolicy from "../../domain/entities/AttendancePolicy.js";
import { date, timestamp } from "../validators/CalendarValidator.js";
import SalaryPolicy from "../../domain/entities/SalaryPolicy.js";
import { id } from "../validators/DesignationValidator.js";
import { check } from "../../domain/entities/Designation.js";

export default class OrganizationPolicyService {
    constructor(repository, policies, calendar, bonuses, authorizationService) {
        this.authorizationService = authorizationService;
        this.bonuses = bonuses;
        this.calendar = calendar;
        this.policies = policies;
        this.repository = repository;
    }

    async getApplicableDesignations(tenantId, branchId, client) {
        if (branchId != null) await this.repository.requireBranch(id(tenantId), id(branchId), client);
        return this.repository.applicable(id(tenantId), branchId ?? null, null, client);
    }

    async validateDesignation(tenantId, branchId, designationId, client) {
        if (branchId != null) await this.repository.requireBranch(id(tenantId), id(branchId), client);
        const [row] = await this.repository.applicable(id(tenantId), branchId ?? null, id(designationId), client);
        check(row, 404, "Active designation unavailable");
        return row;
    }

    async resolveSystemDesignation(tenantId, code, client) {
        check(typeof code === "string");
        const row = await this.repository.system(id(tenantId), code, client);
        check(row, 404, "System designation not found");
        return row;
    }

    async lockEligibleTenant(tenant, client) {
        check(client, 500, "Policy changes require a transaction");
        return this.policies.lock(id(tenant), client);
    }

    async lockTenant(tenant, client) {
        check(await this.lockEligibleTenant(tenant, client), 403, "Tenant unavailable");
    }

    async writeActor(user, resource, action, client) {
        // Policy publication takes the stronger tenant lock before authorization.
        if (resource !== "designation") await this.lockTenant(user.tenantId, client);
        await this.authorizationService.authorizeWrite(user, resource + ":" + action, client);
        const owner = user.role === "OWNER";
        check(owner || user.role === "MANAGER", 403, "Access denied");
        return { id: user.id, tenantId: user.tenantId, owner, branchId: user.branchId };
    }

    async authorizeManagerWrite(user, action, client) {
        await this.lockTenant(user.tenantId, client);
        const actor = await this.repository.actor(user, action, client, "manager");
        check(actor.owner, 403, "Owner required");
    }

    async resolveSalary(tenant, designation, at, client) {
        const instant = await this.resolveSalaryInstant(tenant, at, client);
        const row = await this.policies.salary(id(tenant), designation, instant, client);
        if (!row) return systemSalary;
        return { ...row, configured: true, source: row.designation_id ? sources.designation : sources.tenant };
    }

    async effectiveSalary(tenant, designation, at, client) {
        const effectiveAt = at == null ? await this.policies.now(client)
            : await this.resolveSalaryInstant(tenant, at, client);
        const policy = await this.resolveSalary(tenant, designation, effectiveAt, client);
        return { source: policy.source, configured: policy.configured, policy,
            effectiveAt: new Date(effectiveAt).toISOString() };
    }

    async getDefaultSalaryPolicy(tenant, at = null, client) {
        return this.resolveSalary(tenant, null, at, client);
    }

    async getApplicableSalaryPolicy(tenant, designation, at = null, client) {
        return this.resolveSalary(tenant, id(designation), at, client);
    }

    async salaryViolation(tenant, designation, amount, client) {
        const policy = await this.getApplicableSalaryPolicy(tenant, designation, null, client);
        return SalaryPolicy.violation(policy, amount);
    }

    async listManagerSalaryViolations(tenant, { after = null, limit = 100 } = {}, client) {
        check(Number.isInteger(limit) && limit > 0 && limit <= 100);
        const designation = await this.resolveSystemDesignation(tenant, "BRANCH_MANAGER", client);
        const policy = await this.getApplicableSalaryPolicy(tenant, designation.id, null, client);
        if (!policy.configured) return [];
        const rows = await this.policies.managerSalaryViolations(tenant, policy, after == null ? null : id(after), limit, client);
        return rows.map(row => ({
            employeeId: row.id, branchId: row.branch_id, policyId: policy?.id ?? null,
            violation: SalaryPolicy.violation(policy, row.salary)
        }));
    }

    async validateSalary(tenant, designation, amount, client) {
        if (client) await this.lockTenant(tenant, client);
        const policy = await this.getApplicableSalaryPolicy(tenant, designation, null, client);
        const violation = SalaryPolicy.violation(policy, amount);
        check(!violation, 422, violation);
        return policy;
    }

    async validateManagerSalary(tenant, amount, previous, client) {
        if (previous != null && SalaryPolicy.cents(previous) === SalaryPolicy.cents(amount)) return;
        const designation = await this.resolveSystemDesignation(tenant, "BRANCH_MANAGER", client);
        await this.validateSalary(tenant, designation.id, amount, client);
    }

    async resolveManagerLimit(tenant, branch, at, client) {
        const tenantId = id(tenant);
        if (branch != null) await this.repository.requireBranch(tenantId, id(branch), client);
        const row = await this.policies.limit(tenantId, branch, client, at);
        if (!row) return systemManagerLimit;
        return { ...row, source: row.branch_id ? sources.branch : sources.tenant, configured: true };
    }

    async getApplicableManagerLimit(tenant, branch, client) {
        return this.resolveManagerLimit(tenant, id(branch), null, client);
    }

    async effectiveManagerLimit(tenant, branch, at, client) {
        const effectiveAt = at == null ? await this.policies.now(client)
            : typeof at === "string" && at.length === 10 ? await this.localMidnight(tenant, at, client) : at;
        const policy = await this.resolveManagerLimit(tenant, branch, effectiveAt, client);
        return { source: policy.source, configured: policy.configured, policy,
            effectiveAt: new Date(effectiveAt).toISOString() };
    }

    async validateManagerCapacity(tenant, branch, employeeId, client) {
        await this.lockTenant(tenant, client);
        if (branch == null) return;
        const policy = await this.getApplicableManagerLimit(tenant, branch, client);
        if (policy.max_active_managers !== null) await this.checkManagerCount(tenant, branch, policy.max_active_managers, client, employeeId, true);
    }

    async checkManagerCount(tenant, branch, maximum, client, excluded = null, adding = false) {
        const exceeded = await this.policies.exceeded(tenant, branch, adding ? maximum - 1 : maximum, excluded, client);
        if (exceeded) check(false, 409,
            `Branch ${exceeded.branch_id} has ${exceeded.active_count} active managers. Limit: ${maximum}.`);
    }

    async getTenantBusinessDate(tenant, instant = null, client) {
        return this.calendar.businessDate(id(tenant), instant == null ? null : timestamp(instant), client);
    }

    async getAttendancePolicy(tenant, day = null, client) {
        const businessDate = day == null ? await this.getTenantBusinessDate(tenant, null, client) : date(day);
        const [policy] = await this.calendar.policies(id(tenant), { date: businessDate }, client);
        if (!policy) return systemAttendance;
        return { ...policy, source: sources.tenant, configured: true, schedule_enforced: true };
    }

    async effectiveAttendance(tenant, day, client) {
        const policy = await this.getAttendancePolicy(tenant, day, client);
        return { source: policy.source, configured: policy.configured, effectiveAt: day, policy };
    }

    async getTenantTimezone(tenant, day = null, client) {
        return (await this.getAttendancePolicy(tenant, day, client)).timezone;
    }

    async resolveSalaryInstant(tenant, at, client) {
        if (typeof at !== "string" || at.length !== 10) return at;
        return this.localMidnight(tenant, at, client);
    }

    async localMidnight(tenant, at, client) {
        const zone = await this.getTenantTimezone(tenant, at, client);
        const { opening } = await this.calendar.atLocalTime(at, zone, "00:00", "00:00", 0, client);
        return opening;
    }

    async getWorkingDays(tenant, day, client) {
        return (await this.getAttendancePolicy(tenant, day, client)).working_days;
    }

    async isHoliday(tenant, day, client) {
        const rows = await this.calendar.holidays(id(tenant), { from: date(day), to: day }, client);
        return rows.length > 0;
    }

    async isWorkingDay(tenant, day, client) {
        return (await this.getBusinessDaySchedule(tenant, day, client)).isWorkingDay;
    }

    async getBusinessDaySchedule(tenant, day, client) {
        const policy = await this.getAttendancePolicy(tenant, date(day), client);
        const holiday = await this.isHoliday(tenant, day, client);
        if (!policy.schedule_enforced) {
            return { date: day, policyId: null, timezone: policy.timezone, schedule_enforced: false,
                opening: null, closing: null, cutoff: null, isHoliday: holiday, isWorkingDay: !holiday };
        }
        const weekday = new Date(day).getUTCDay() || 7;
        const times = await this.calendar.atLocalTime(day, policy.timezone, policy.office_start,
            policy.office_end, policy.grace_minutes, client);
        check(times.cutoff < times.closing, 409, "Invalid shift across timezone transition");
        return { date: day, policyId: policy.id, timezone: policy.timezone, schedule_enforced: true, ...times,
            isHoliday: holiday, isWorkingDay: !holiday && policy.working_days.includes(weekday) };
    }

    async calculateArrivalStatus(tenant, instant, client) {
        const arrival = timestamp(instant);
        const day = await this.getTenantBusinessDate(tenant, arrival, client);
        const schedule = await this.getBusinessDaySchedule(tenant, day, client);
        return AttendancePolicy.arrival(schedule, arrival);
    }

    async validateBonusPolicy(tenant, body, client) {
        const data = bonusInput(body);
        const scope = { tenantId: id(tenant), owner: true };
        for (const designationId of data.designationIds) {
            const row = await this.repository.find(scope, designationId, client, Boolean(client));
            check(row.is_active, 409, "Inactive designation cannot receive a new policy");
            if (row.branch_id) await this.repository.requireBranch(scope.tenantId, row.branch_id, client);
        }
        return data;
    }

    async getApplicableBonusPolicies(tenant, designation, at, client, actor) {
        const tenantId = id(tenant);
        const scope = actor ?? { tenantId, owner: true };
        check(scope.tenantId === tenantId, 403, "Tenant mismatch");
        const designationId = id(designation);
        await this.repository.find(scope, designationId, client);
        const day = at == null ? await this.getTenantBusinessDate(tenantId, null, client) : date(at);
        return this.bonuses.read(scope, { designationId, day, active: true }, client);
    }

    async effectiveBonus(tenant, designation, at, client, actor) {
        const policies = await this.getApplicableBonusPolicies(tenant, designation, at, client, actor);
        return policies.length ? { source: sources.designation, configured: true, policies } : systemBonus;
    }

    calculateBonusAmount(policy, businessAmount) {
        return BonusPolicy.calculate(policy, businessAmount);
    }
}
