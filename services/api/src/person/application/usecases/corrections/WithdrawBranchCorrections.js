export class WithdrawBranchCorrections {
    constructor(people,audit) {
        this.people = people;
        this.audit = audit;
    }

    // BranchMutation already holds tenant and branch locks on this transaction.
    async execute(actor,branchId,cause,client,repo) {
        const ids = await repo.pendingPeople(branchId);
        if (!ids.length) return;
        await this.people.lockPeople(actor.tenantId,ids,client);
        for (const request of await repo.lockPending(branchId)) {
            const resolved = await repo.advance(request,"withdrawn");
            await repo.clear(request.id);
            await this.audit.log({tenantId:actor.tenantId,branchId,userId:actor.id,
                entityType:"person_correction",entityId:request.id,action:"person.correction_auto_withdrawn",
                oldValues:{status:"pending",version:request.version},
                newValues:{status:resolved.status,version:resolved.version},
                metadata:{cause,personId:request.personId,personVersion:request.personVersion}},client);
        }
    }
}
