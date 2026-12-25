import { check, uuid } from "../../person/domain/Person.js";

export class SaleDraftService {
    constructor(dependencies) { Object.assign(this,dependencies); }

    // Branch deletion supplies the locked branch and its existing transaction.
    async discardBranchDrafts(actor, branchId, client) {
        check(actor?.accountType === "tenant_owner" && actor.role === "OWNER" && actor.tenantId,
            403, "Branch access denied");
        check(typeof client?.query === "function", 500, "Branch draft cleanup requires a transaction client");
        const id = uuid(branchId);
        return this.repository(actor, client).discardBranchDrafts(id);
    }

    async execute(actor,request) {
        const writing = request.action!=="view";
        check(actor?.tenantId && ((!writing && actor.role==="OWNER") ||
            (["MANAGER","DATA_OPERATOR"].includes(actor.role) && actor.branchId && actor.employeeId)),
            403,"Draft access denied");
        return this.unitOfWork.execute(async client => {
            const repo = this.repository(actor,client);
            if (writing) check(await repo.lockBranch(),403,"Branch unavailable");
            await this.personService.authorize(actor,"sale_draft:"+request.action,client);
            const context = {actor,client,repo};
            if (writing || request.id) {
                if (request.action!=="discard") await this.personService.authorize(actor,writing ? "person:lookup" : "person:view",client);
                context.keys = this.keys();
                await this.people.checkKeys(context.keys.checks(),client,writing);
            }
            return (writing ? this.write : this.read).execute(context,request);
        });
    }
}
