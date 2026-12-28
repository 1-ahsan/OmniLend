import { check,fields,normalizeCnic,Person,uuid } from "../../../identity/person/domain/Person.js";

export function validateDraft(action,body,key) {
    check(typeof key==="string" && /^[!-~]{1,100}$/.test(key),400,"Idempotency-Key required");
    fields(body,action==="discard" ? ["version"] : action==="create" ? ["buyer","guarantors"] :
        ["version","buyer","guarantors"]);
    if (action!=="create") check(Number.isSafeInteger(body.version) && body.version>0,400,"Version required");
    if (action==="discard") return;
    check(Array.isArray(body.guarantors ?? []) && body.guarantors!==null);
    return [body.buyer,...(body.guarantors ?? [])].map((input,position) => {
        if (position===0 && input==null) return null;
        check(input && typeof input==="object" && !Array.isArray(input));
        if ("personId" in input) {
            fields(input,["personId"]);
            return {personId:uuid(input.personId)};
        }
        const cnic = normalizeCnic(input.cnic);
        return Object.keys(input).length===1 ? {cnic} : new Person(input);
    });
}

export function receipt({id,number,version}) {
    return {id,number:"SD-"+String(number).padStart(6,"0"),version};
}

export function snapshot(version,rows) {
    return {version,participants:rows.map(({position,personId,lookup,encrypted,encryptionVersion}) =>
        personId ? {position,personId} : {position,encryptionVersion,lookup:lookup.toString("hex"),ciphertext:encrypted.toString("base64")})};
}
