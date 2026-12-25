import { check,fields,Person } from "./Person.js";

const editable = ["name","fatherName","phone","alternatePhone","email","address","income",
    "occupation","livingSituation","educationLevel","maritalStatus"];
const reasons = ["INACCURATE_INFORMATION","INCOMPLETE_INFORMATION","REQUESTER_UNAVAILABLE","OTHER"];

export class PersonCorrection {
    static propose(row,cnic,changes,previous={},remove=[]) {
        fields(changes,editable);
        check(Array.isArray(remove) && remove.every(key => editable.includes(key) &&
            Object.hasOwn(previous,key) && !Object.hasOwn(changes,key)));
        for (const value of Object.values(changes)) {
            check((typeof value==="string" && value.trim()) || typeof value==="number");
        }
        const proposed = {...previous,...changes};
        for (const key of remove) delete proposed[key];
        const current = Object.fromEntries(editable.map(key => [key,row[key]]));
        const profile = new Person({...current,...proposed,cnic});
        const delta = Object.fromEntries(Object.keys(proposed)
            .filter(key => profile[key]!==current[key]).map(key => [key,profile[key]]));
        check(Object.keys(delta).length,400,"A profile change is required");
        check(JSON.stringify(previous)!==JSON.stringify(delta),400,"Proposal unchanged");
        return {profile,delta};
    }

    static pending(request,version) {
        check(Number.isSafeInteger(version) && version>0);
        check(request.status==="pending" && request.version===version,409,"Review the latest correction");
    }

    static reason(code) {
        if (code==null || (typeof code==="string" && !code.trim())) return null;
        check(reasons.includes(code),400,"Valid rejection code required");
        return code;
    }
}
