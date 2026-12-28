import { check, uuid } from "../../../identity/person/domain/Person.js";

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
        check(["view", "create", "update", "discard"].includes(request.action), 400, "Invalid draft action");
        if (request.commercial) check(["view","update"].includes(request.action),400,"Invalid commercial action");
        const writing = request.action!=="view";
        check(actor?.tenantId && ((!writing && actor.role==="OWNER") ||
            (["MANAGER","DATA_OPERATOR"].includes(actor.role) && actor.branchId && actor.employeeId)),
            403,"Draft access denied");
        return this.unitOfWork.execute(async client => {
            const repo = this.repository(actor,client);
            if (writing) check(await repo.lockBranch(),403,"Branch unavailable");
            const mode = !writing && !request.id ? "list" : request.action;
            const identity = await this.identityForDraft(actor, client, mode);
            const context = {actor,client,repo,identity};
            if (request.commercial && !writing) return this.commercial.read(context,request);
            if (writing || request.id) context.keys = this.keys();
            return (writing ? this.write : this.read).execute(context,request);
        });
    }
}
