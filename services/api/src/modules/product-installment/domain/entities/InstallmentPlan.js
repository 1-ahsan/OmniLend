import { formatMoney, parseMoney } from "../../../../shared/money.js";

export default class InstallmentPlan {
    constructor(data = {}) {
        const { name, baseAmount, monthlyInstallment, noOfInstallments } = data ?? {};
        if (typeof name !== "string" || !name.trim() || [...name.trim()].length > 150) {
            throw new RangeError("Plan name must contain 1 to 150 characters.");
        }
        this.name = name.trim();
        this.baseAmount = InstallmentPlan.amount(baseAmount);
        this.monthlyInstallment = InstallmentPlan.amount(monthlyInstallment);

        const maxInteger = 2147483647;
        if (!Number.isInteger(noOfInstallments) ||
            noOfInstallments < 1 ||
            noOfInstallments > maxInteger) {
            throw new RangeError("Installment count must be a positive integer within database range.");
        }
        this.noOfInstallments = noOfInstallments;
    }

    static amount(value) {
        const invalid = "Amounts must be positive with up to ten whole digits and two decimals.";
        // Keep the plan's ten-digit input width, including leading zeros.
        if (typeof value === "string" && value.split(".", 1)[0].length > 10) {
            throw new RangeError(invalid);
        }
        let paisa;
        try {
            paisa = parseMoney(value, 12);
        } catch (error) {
            if (error instanceof RangeError || error instanceof TypeError) throw new RangeError(invalid);
            throw error;
        }
        if (paisa === 0n) throw new RangeError(invalid);
        return formatMoney(paisa);
    }
}
