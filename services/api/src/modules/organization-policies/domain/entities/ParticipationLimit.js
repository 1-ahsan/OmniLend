export const unlimited = Object.freeze({
    maxCustomerParticipation: null,
    maxGuarantorParticipation: null,
    maxCombinedParticipation: null
});

export function validLimit(value) {
    return value === null || (Number.isInteger(value) && value >= 0 && value <= 2147483647);
}
