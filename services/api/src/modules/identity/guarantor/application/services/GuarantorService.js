import { check,uuid } from "../../../person/domain/Person.js";

export class GuarantorService {
    constructor(persons,establishGuarantees) {
        this.persons = persons;
        this.establishGuarantees = establishGuarantees;
    }

    // Resolve the buyer first. The caller inserts the approved sale next and owns commit/rollback.
    async forSaleApproval(actor,inputs,saleId,customerId,client) {
        check(Array.isArray(inputs));
        await this.persons.guardApproval(actor,client);
        await this.persons.authorize(actor,"guarantor:establish",client);
        return this.establishGuarantees.execute(actor,inputs,uuid(saleId),uuid(customerId),client);
    }
}
