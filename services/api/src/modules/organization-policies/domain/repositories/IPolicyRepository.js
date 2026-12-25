export default class IPolicyRepository {
    async lock(tenant, client) { throw new Error("Implement lock"); }
    async now(client) { throw new Error("Implement now"); }
    async resetVersions(salary, actor, prior, at, mode, client) { throw new Error("Implement resetVersions"); }
    async resetSalary(actor, prior, at, mode, client) { throw new Error("Implement resetSalary"); }
    async salary(tenant, designation, at, client) { throw new Error("Implement salary"); }
    async managerSalaryViolations(tenant, policy, after, limit, client) { throw new Error("Implement managerSalaryViolations"); }
    async hasSalary(tenant, client) { throw new Error("Implement hasSalary"); }
    async limit(tenant, branch, client, at) { throw new Error("Implement limit"); }
    async exceeded(tenant, branch, maximum, excluded, client) { throw new Error("Implement exceeded"); }
    async read(salary, actor, options, client) { throw new Error("Implement read"); }
    async close(salary, tenant, policyId, at, client) { throw new Error("Implement close"); }
    async insert(salary, actor, scopeId, input, at, client) { throw new Error("Implement insert"); }
    async recipients(tenant, branch, resource, client) { throw new Error("Implement recipients"); }
}
