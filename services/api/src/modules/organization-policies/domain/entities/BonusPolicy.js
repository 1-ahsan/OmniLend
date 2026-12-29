import { check } from "./Designation.js";
import SalaryPolicy from "./SalaryPolicy.js";

export default class BonusPolicy {
    static category(value) {
        check(["SALES", "RECOVERY", "TARGET_ACHIEVEMENT", "OTHER"].includes(value), 400, "Invalid bonus category");
        return value;
    }

    static rate(value) {
        check(["string", "number"].includes(typeof value) && /^\d{1,3}(\.\d{1,4})?$/.test(String(value)),
            400, "Expected a percentage with at most four decimal places");
        const [whole, fraction = ""] = String(value).split(".");
        const rate = BigInt(whole + fraction.padEnd(4, "0"));
        check(rate > 0n && rate <= 1000000n, 400, "Percentage must be in (0,100]");
        return rate;
    }

    static validate(data) {
        this.category(data.bonusType);
        if (data.calculationType === "FIXED_AMOUNT") {
            check(data.percentage === undefined && SalaryPolicy.cents(data.fixedAmount) > 0n,
                400, "Only a positive fixed amount is allowed");
        } else {
            check(data.calculationType === "PERCENTAGE" && data.fixedAmount === undefined,
                400, "Invalid calculation type or fixed amount");
            this.rate(data.percentage);
        }
        if (data.minimumQualifyingAmount != null) SalaryPolicy.cents(data.minimumQualifyingAmount);
    }

    static calculate(policy, amount) {
        const cents = SalaryPolicy.cents(amount, true);
        if (cents < SalaryPolicy.cents(policy.minimum_qualifying_amount ?? 0)) return "0.00";
        let bonus;
        if (policy.calculation_type === "FIXED_AMOUNT") {
            bonus = SalaryPolicy.cents(policy.fixed_amount);
        } else {
            check(policy.calculation_type === "PERCENTAGE", 400, "Invalid calculation type");
            // Four decimal percentage places. Round half up once, to the nearest cent.
            bonus = (cents * this.rate(policy.percentage) + 500000n) / 1000000n;
        }
        return (bonus / 100n) + "." + String(bonus % 100n).padStart(2, "0");
    }
}
