export class EstablishCustomer {
    constructor(repository,audit) {
        this.repository = repository;
        this.audit = audit;
    }

    async execute(actor,personId,saleId,client) {
        const existing = await this.repository.find(actor.tenantId,{personId},client);
        if (existing) return existing.id;
        const id = await this.repository.establish(actor,personId,saleId,client);
        await this.audit.log({tenantId:actor.tenantId,userId:actor.id,branchId:actor.branchId,
            entityType:"customer",entityId:id,action:"customer.established",metadata:{saleId}},client);
        return id;
    }
}
