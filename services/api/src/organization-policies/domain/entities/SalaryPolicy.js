import { check } from "./Designation.js";

export default class SalaryPolicy {
    static cents(value) {
        check(["number", "string"].includes(typeof value) && /^\d{1,10}(\.\d{1,2})?$/.test(String(value)),
            400, "Expected a nonnegative amount with at most two decimal places");
        const [whole, fraction = ""] = String(value).split(".");
        return BigInt(whole + fraction.padEnd(2, "0"));
    }

    static violation(policy, salary) {
        const amount = this.cents(salary);
        if (!policy) return "missing_policy";
        if (amount < this.cents(policy.min_salary)) return "below_minimum";
        if (amount > this.cents(policy.max_salary)) return "above_maximum";
        return null;
    }
}
