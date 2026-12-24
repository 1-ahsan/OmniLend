import { check,fields,uuid } from "../../domain/Person.js";

export class PersonService {
    constructor(dependencies) { Object.assign(this,dependencies); }

    async authorize(actor,permission,client) {
        check(actor?.tenantId && (actor.role === "OWNER" ||
            (["MANAGER","DATA_OPERATOR"].includes(actor.role) && actor.branchId && actor.employeeId))
            && await this.repository.allowed(actor,permission,client),403,"Identity access denied");
    }

    async search(actor,input,name) {
        await this.authorize(actor,"person:search");
        if (input?.relationship === "customer") await this.authorize(actor,"customer:view");
        return this.searchPersons.execute(actor,input,name);
    }

    async lookup(actor,input) {
        await this.authorize(actor,"person:lookup");
        return this.lookupPerson.execute(actor,input,this.keys());
    }

    async relationships(actor,id) {
        await this.authorize(actor,"person:view_relationships");
        await this.authorize(actor,"customer:view");
        return this.getRelationships.execute(actor,uuid(id));
    }

    async get(actor,id,options = {}) {
        fields(options,["sensitive"]);
        check(options.sensitive === undefined || options.sensitive === "true");
        return this.unitOfWork.execute(async client => {
            await this.authorize(actor,"person:view",client);
            const personId = uuid(id);
            if (options.sensitive) {
                await this.authorize(actor,"person:view_sensitive",client);
                const customer = await this.customers.find(actor.tenantId,{personId},client);
                check(actor.role === "OWNER" || (actor.role === "MANAGER" && customer?.branchId === actor.branchId),
                    403,"Sensitive profile unavailable");
            }
            return this.getPerson.execute(actor,personId,options.sensitive ? this.keys() : null,client);
        });
    }

    async resolveForApproval(actor,input,client) {
        check(client && actor?.role === "MANAGER" && actor.branchId && actor.employeeId && actor.tenantId,
            403,"Branch manager approval required");
        await this.repository.guardApproval(actor,client);
        await this.authorize(actor,"person:lookup",client);
        await this.authorize(actor,"customer:view",client);
        return this.resolvePerson.execute(actor,input,this.keys(),client);
    }
}
