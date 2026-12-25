import { check, uuid } from "./references.js";

export function date(value) {
    check(typeof value === "string" && /^[1-9]\d{3}-\d\d-\d\d$/.test(value)
        && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().startsWith(value),400,"Invalid date");
    return value;
}

export function pagination({page="1",limit="20"}) {
    check([page,limit].every(n=>typeof n==="string" && /^[1-9]\d{0,8}$/.test(n)) && +limit<=100,400,"Invalid pagination");
    return {page:+page,limit:+limit,offset:(page-1)*limit};
}

export function branchScope(actor,branchId) {
    if (branchId!==undefined) uuid(branchId);
    if (actor.role==="OWNER") return branchId;
    check(!branchId || branchId===actor.branchId,403,"Branch denied");
    return actor.branchId;
}
