import { check } from "./Designation.js";

export default class SalaryPolicy {
    static cents(value, businessAmount = false) {
        const format = businessAmount ? /^\d{1,12}(\.\d{1,2})?$/ : /^\d{1,10}(\.\d{1,2})?$/;
        check(["number", "string"].includes(typeof value) && format.test(String(value)),
            400, "Expected a nonnegative amount with at most two decimal places");
        const [whole, fraction = ""] = String(value).split(".");
        return BigInt(whole + fraction.padEnd(2, "0"));
    }

    static violation(policy, salary) {
        const amount = this.cents(salary);
        if (amount < this.cents(policy.min_salary)) return "below_minimum";
        if (policy.max_salary !== null && amount > this.cents(policy.max_salary)) return "above_maximum";
        return null;
    }
}
