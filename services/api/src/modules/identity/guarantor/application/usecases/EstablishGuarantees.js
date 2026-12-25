import { check } from "../../../person/domain/Person.js";

export class EstablishGuarantees {
    constructor(repository,audit,persons) {
        this.repository = repository;
        this.audit = audit;
        this.persons = persons;
    }

    async execute(actor,inputs,saleId,customerId,client) {
        const buyer = await this.repository.buyer(actor.tenantId,customerId,client);
        check(buyer,409,"Resolved buyer required");
        const participants = new Set();
        for (const input of inputs) {
            const personId = await this.persons.resolveForApproval(actor,input,client);
            check(personId !== buyer,409,"Buyer cannot guarantee this sale");
            check(!participants.has(personId),409,"Duplicate guarantor");
            participants.add(personId);
        }

        const results = [];
        const base = {tenantId:actor.tenantId,branchId:actor.branchId,userId:actor.id};
        for (const personId of participants) {
            const existing = await this.repository.find(actor.tenantId,personId,client);
            const guarantorId = existing?.id ?? await this.repository.establish(actor.tenantId,personId,saleId,client);
            if (!existing) {
                await this.audit.log({...base,entityType:"guarantor",entityId:guarantorId,
                    action:"guarantor.established",metadata:{saleId}},client);
            }
            const id = await this.repository.participate(actor,personId,saleId,customerId,client);
            check(id,409,"Duplicate guarantor");
            await this.audit.log({...base,entityType:"sale_guarantor",entityId:id,
                action:"guarantee.approved",metadata:{saleId,guarantorId}},client);
            results.push({personId,guarantorId});
        }
        return results;
    }
}
