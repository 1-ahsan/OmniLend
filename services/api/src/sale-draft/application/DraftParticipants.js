import { check,masked,Person } from "../../person/domain/Person.js";

export class DraftParticipants {
    constructor(people) { this.people = people; }

    async resolve({actor,keys,client},id,version,inputs) {
        const tenant = actor.tenantId;
        const seen = new Set();
        const rows = [];
        for (const [position,input] of inputs.entries()) {
            const query = input.personId ? {id:input.personId} : {lookup:keys.lookup(tenant,input.cnic)};
            const person = await this.people.find(tenant,query,client);
            check(!input.personId || person,404,"Person unavailable");
            const lookup = person?.lookup ?? query.lookup;
            const token = lookup.toString("hex");
            check(!seen.has(token),400,"Duplicate participant");
            seen.add(token);
            if (person) {
                keys.open(tenant,person);
                rows.push({position,lookup,personId:person.id});
            } else {
                check(input instanceof Person,400,"Complete participant profile required");
                const encrypted = keys.protect([tenant,id,version,position,token],input);
                rows.push({position,lookup,encrypted,encryptionVersion:keys.version});
            }
        }
        return rows;
    }

    async read({actor,keys,client,repo},draft) {
        const tenant = actor.tenantId;
        const profiles = [];
        for (const row of await repo.participants(draft.id)) {
            // An approval elsewhere may have established this identity since the last save.
            const person = await this.people.find(tenant,{lookup:row.lookup},client);
            if (person) {
                check(!row.personId || row.personId===person.id,409,"Identity changed");
                keys.open(tenant,person);
                profiles.push({kind:"existing",...masked(person)});
            } else {
                check(!row.personId,409,"Identity changed");
                const profile = keys.reveal([tenant,draft.id,draft.version,row.position,row.lookup.toString("hex")],row);
                profiles.push({kind:"provisional",...actor.role==="OWNER" ? masked(profile) : profile});
            }
        }
        const [buyer,...guarantors] = profiles;
        return {buyer,guarantors};
    }
}
