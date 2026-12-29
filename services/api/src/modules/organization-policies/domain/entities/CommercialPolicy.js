import { check } from "../../../../shared/validation/references.js";

function percentage(value, maximum) {
    check(["number","string"].includes(typeof value) && /^(0|[1-9]\d{0,3})(\.\d{1,2})?$/.test(String(value)),
        400, "Expected a nonnegative percentage with at most two decimal places");
    const [whole, fraction = ""] = String(value).split(".");
    check(Number(whole) < maximum || (Number(whole) === maximum && !/[1-9]/.test(fraction)),
        400, "Percentage cannot exceed " + maximum + "%");
    return whole + "." + fraction.padEnd(2, "0");
}

export function commercialPolicy(resource, body) {
    const pricing = resource === "commercial-pricing";
    const fields = pricing ? ["minimumCashMarkupPercent","minimumInstallmentMarkupPercent","minimumDownPaymentPercent"]
        : ["minimumMonths","maximumMonths"];
    check(body && typeof body === "object" && !Array.isArray(body) &&
        Object.keys(body).length === fields.length && fields.every(key => Object.hasOwn(body,key)),
        400, "Provide exactly the required policy fields");
    if (pricing) {
        return {
            minimumCashMarkupPercent: percentage(body.minimumCashMarkupPercent, 1000),
            minimumInstallmentMarkupPercent: percentage(body.minimumInstallmentMarkupPercent, 1000),
            minimumDownPaymentPercent: percentage(body.minimumDownPaymentPercent, 100)
        };
    }
    const { minimumMonths, maximumMonths } = body;
    check(Number.isInteger(minimumMonths) && Number.isInteger(maximumMonths) &&
        minimumMonths > 0 && maximumMonths >= minimumMonths && maximumMonths <= 2147483647,
        400, "Expected an ordered range of positive whole months");
    return { minimumMonths, maximumMonths };
}
