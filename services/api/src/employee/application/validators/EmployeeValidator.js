import { id, keys } from "../../../organization-policies/application/validators/DesignationValidator.js";
import { pagination, date } from "../../../organization-policies/application/validators/CalendarValidator.js";
import SalaryPolicy from "../../../organization-policies/domain/entities/SalaryPolicy.js";
import Employee from "../../domain/entities/Employee.js";

const profile = ["name","phone","email","cnic","joiningDate"];
const assignment = ["designationId","confirmAccountChange","email","reason"];
const fields = {
    create: [...profile,"branchId","designationId","salary"], update: profile,
    deactivate:["reason"], reactivate:["reason"], terminate:["reason"],
    rehire:[...assignment,"branchId","salary"], designation:[...assignment,"salary"],
    "resolve-designation":assignment, salary:["salary","reason"], "reset-password":[],
    schedule:["destinationBranchId","destinationDesignationId","reason"],
    cancel:[], "assign-branch":["branchId"]
};

export function validate(action, input, legacy) {
    if (action === "list") {
        const page = pagination(input,["branchId","designationId","employmentStatus","unresolved","salaryViolation","search"]);
        for (const key of ["unresolved","salaryViolation"]) {
            Employee.require([undefined,"true","false"].includes(input[key]),"Invalid filter",400);
        }
        Employee.require([undefined,"active","inactive","terminated"].includes(input.employmentStatus),"Invalid status",400);
        input = { ...input, ...page };
    } else keys(input, legacy && action==="create" ? [...profile,"branchId","salary","bonus"] : fields[action] ?? []);
    const data = { ...input };
    for (const key of ["branchId","designationId","destinationBranchId","destinationDesignationId"]) {
        if (key in data && !(key==="branchId" && data[key]===null)) data[key]=id(data[key]);
    }
    for (const [key,max] of Object.entries({name:150,phone:30,cnic:30,email:255,reason:1000,search:100})) {
        if (!(key in data)) continue;
        const value=data[key];
        Employee.require(typeof value==="string" && (value.trim() || key==="search") && value.length<=max
            && !value.includes("\0"),"Invalid "+key,400);
        data[key]=value.trim();
    }
    if (data.email) {
        Employee.require(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email),"Invalid email",400);
        data.email=data.email.toLowerCase();
    }
    if ("joiningDate" in data) date(data.joiningDate);
    if (action==="create") Employee.require(data.name,"Name required",400);
    if (legacy && action==="create") data.salary ??= 0;
    if ("salary" in data || ["salary","create","rehire"].includes(action)) SalaryPolicy.cents(data.salary);
    if ("bonus" in data) SalaryPolicy.cents(data.bonus);
    if (["salary","terminate","schedule"].includes(action) || (action==="designation" && "salary" in data))
        Employee.require(data.reason,"Reason required",400);
    return data;
}
