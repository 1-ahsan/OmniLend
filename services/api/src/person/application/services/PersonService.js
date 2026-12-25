import { check,fields,masked,normalizeCnic,uuid } from "../../domain/Person.js";

export class PersonService {
    constructor(dependencies) { Object.assign(this,dependencies); }

    async authorize(actor,permission,client) {
        check(actor?.tenantId && (actor.role === "OWNER" ||
            (["MANAGER","DATA_OPERATOR"].includes(actor.role) && actor.branchId && actor.employeeId))
            && await this.repository.allowed(actor,permission,client),403,"Identity access denied");
    }

    async forDraft(actor, client, mode) {
        const requireTransaction = () => check(typeof client?.query === "function"
            && client.getTransactionStatus?.() === "T", 500, "Draft identity requires an active transaction");
        requireTransaction();
        check(["list", "view", "create", "update", "discard"].includes(mode), 400, "Invalid draft mode");
        const writing = mode !== "list" && mode !== "view";
        check(!writing || actor?.role !== "OWNER", 403, "Draft access denied");
        await this.authorize(actor, "sale_draft:" + (mode === "list" ? "view" : mode), client);
        if (mode === "list") return {};
        if (mode !== "discard") await this.authorize(actor, writing ? "person:lookup" : "person:view", client);

        const tenant = actor.tenantId;
        const keys = this.keys();
        await this.repository.checkKeys(keys.checks(), client, writing);
        if (mode === "discard") return {};

        if (mode === "view") {
            return { read: async (lookup, expectedId) => {
                requireTransaction();
                const person = await this.repository.find(tenant, { lookup }, client);
                check(!expectedId || expectedId === person?.id, 409, "Identity changed");
                if (!person) return null;
                keys.open(tenant, person);
                return masked(person);
            } };
        }

        return { resolve: async (input, onLookup) => {
            requireTransaction();
            const query = input.personId ? { id: uuid(input.personId) }
                : { lookup: keys.lookup(tenant, normalizeCnic(input.cnic)) };
            const person = await this.repository.find(tenant, query, client);
            check(!query.id || person, 404, "Person unavailable");
            const lookup = person?.lookup ?? query.lookup;
            // Sales rejects duplicates before permanent identity verification.
            onLookup(lookup.toString("hex"));
            if (!person) return { lookup };
            keys.open(tenant, person);
            return { lookup, personId: person.id };
        } };
    }

    async search(actor,input,name) {
        await this.authorize(actor,"person:search");
        if (input?.relationship === "customer") await this.authorize(actor,"customer:view");
        if (input?.relationship === "guarantor") await this.authorize(actor,"guarantor:view");
        return this.searchPersons.execute(actor,input,name);
    }

    async lookup(actor,input) {
        await this.authorize(actor,"person:lookup");
        return this.lookupPerson.execute(actor,input,this.keys());
    }

    async relationships(actor,id) {
        await this.authorize(actor,"person:view_relationships");
        await this.authorize(actor,"customer:view");
        const view = await this.repository.allowed(actor,"guarantor:view");
        const history = view && ["OWNER","MANAGER"].includes(actor.role)
            && await this.repository.allowed(actor,"guarantor:history");
        return this.getRelationships.execute(actor,uuid(id),{view,history});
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

    async guardApproval(actor,client) {
        check(client && actor?.role === "MANAGER" && actor.branchId && actor.employeeId && actor.tenantId,
            403,"Branch manager approval required");
        await this.repository.guardApproval(actor,client);
        await this.authorize(actor,"person:lookup",client);
        await this.authorize(actor,"customer:view",client);
    }

    async resolveForApproval(actor,input,client) {
        await this.guardApproval(actor,client);
        return this.resolvePerson.execute(actor,input,this.keys(),client);
    }
}
