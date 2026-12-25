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
        const isNumericInput = typeof value === "number" || typeof value === "string";
        const amountPattern = /^\d{1,10}(\.\d{1,2})?$/;

        if (!isNumericInput || !amountPattern.test(String(value)) || Number(value) <= 0) {
            throw new RangeError("Amounts must be positive with up to ten whole digits and two decimals.");
        }
        return Number(value).toFixed(2);
    }
}
