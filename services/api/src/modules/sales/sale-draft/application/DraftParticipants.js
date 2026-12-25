import { check,masked,Person } from "../../../identity/person/domain/Person.js";

export class DraftParticipants {
    async resolve({actor,keys,identity},id,version,inputs) {
        const tenant = actor.tenantId;
        const seen = new Set();
        const rows = [];
        const checkDuplicate = token => {
            check(!seen.has(token),400,"Duplicate participant");
            seen.add(token);
        };
        for (const [position,input] of inputs.entries()) {
            const selector = input.personId ? { personId: input.personId } : { cnic: input.cnic };
            const { lookup, personId } = await identity.resolve(selector, checkDuplicate);
            if (personId) {
                rows.push({position,lookup,personId});
            } else {
                check(input instanceof Person,400,"Complete participant profile required");
                const encrypted = keys.protect([tenant,id,version,position,lookup.toString("hex")],input);
                rows.push({position,lookup,encrypted,encryptionVersion:keys.version});
            }
        }
        return rows;
    }

    async read({actor,keys,identity,repo},draft) {
        const tenant = actor.tenantId;
        const profiles = [];
        for (const row of await repo.participants(draft.id)) {
            // An approval elsewhere may have established this identity since the last save.
            const person = await identity.read(row.lookup, row.personId);
            if (person) {
                profiles.push({kind:"existing",...person});
            } else {
                const profile = keys.reveal([tenant,draft.id,draft.version,row.position,row.lookup.toString("hex")],row);
                profiles.push({kind:"provisional",...actor.role==="OWNER" ? masked(profile) : profile});
            }
        }
        const [buyer,...guarantors] = profiles;
        return {buyer,guarantors};
    }
}
