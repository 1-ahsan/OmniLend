export function check(condition, statusCode = 400, message = "Invalid identity input") {
    if (!condition) throw Object.assign(new Error(message), { statusCode });
}

export function uuid(value) {
    check(typeof value === "string" && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value));
    return value.toLowerCase();
}

export function fields(input, allowed) {
    check(input && typeof input === "object" && !Array.isArray(input)
        && Object.keys(input).every(key => allowed.includes(key)));
}

export function normalizeCnic(value) {
    check(typeof value === "string" && /^(?:\d{13}|\d{5}-\d{7}-\d)$/.test(value.trim()));
    return value.trim().replaceAll("-", "");
}

const limits = {name:150, fatherName:150, phone:30, alternatePhone:30, email:255,
    address:500, occupation:100, livingSituation:100, educationLevel:100, maritalStatus:30};

export class Person {
    constructor(input) {
        fields(input, [...Object.keys(limits), "cnic", "income"]);
        this.cnic = normalizeCnic(input.cnic);
        for (const [key, limit] of Object.entries(limits)) {
            const raw = input[key];
            check(raw == null || typeof raw === "string");
            const value = raw?.trim() || null;
            check(!value || (value.length <= limit && !value.includes("\0")));
            this[key] = value;
        }
        check(this.name && this.phone && this.address);
        for (const key of ["phone","alternatePhone"]) {
            if (!this[key]) continue;
            check(/^\+?\d+(?:[ -]\d+)*$/.test(this[key]));
            this[key] = this[key].replace(/[ -]/g,"");
            check(/^\+?\d{10,15}$/.test(this[key]));
        }
        check(!this.email || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(this.email));
        this.email = this.email?.toLowerCase() ?? null;
        this.income = null;
        if (input.income != null && input.income !== "") {
            check(["number","string"].includes(typeof input.income) && /^\d{1,10}(?:\.\d{1,2})?$/.test(input.income));
            this.income = Number(input.income).toFixed(2);
        }
    }

    matches(row) {
        return Object.entries(this).every(([key,value]) => value === null || row[key] === value);
    }
}

export function masked(row) {
    return { id:row.id, name:row.name, phone:"***" + row.phone.slice(-4), cnic:"*****-*******-*" };
}

export function profile(row, cnic) {
    return { ...masked(row), cnic, phone:row.phone, alternatePhone:row.alternatePhone,
        fatherName:row.fatherName, address:row.address, email:row.email, income:row.income,
        occupation:row.occupation, livingSituation:row.livingSituation,
        educationLevel:row.educationLevel, maritalStatus:row.maritalStatus, version:row.version };
}
