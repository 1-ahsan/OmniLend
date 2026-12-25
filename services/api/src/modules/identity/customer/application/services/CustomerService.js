import { uuid } from "../../../person/domain/Person.js";

export class CustomerService {
    constructor(persons,getCustomer,establishCustomer) {
        this.persons = persons;
        this.getCustomer = getCustomer;
        this.establishCustomer = establishCustomer;
    }

    async get(actor,id) {
        await this.persons.authorize(actor,"customer:view");
        return this.getCustomer.execute(actor,id);
    }

    // Caller must use this same transaction for sale approval and roll back on failure.
    async forSaleApproval(actor,input,saleId,client) {
        const approvedSaleId = uuid(saleId);
        const personId = await this.persons.resolveForApproval(actor,input,client);
        const customerId = await this.establishCustomer.execute(actor,personId,approvedSaleId,client);
        return {personId,customerId};
    }
}
