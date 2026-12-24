export const unlimited = Object.freeze({
    maxCustomerParticipation: null,
    maxGuarantorParticipation: null,
    maxCombinedParticipation: null
});

export function validLimit(value) {
    return value === null || (Number.isInteger(value) && value >= 0 && value <= 2147483647);
}

function requireCapacity(limit, otherCount, position, category) {
    if (limit !== null && otherCount >= limit) {
        throw Object.assign(new Error("Participation limit exceeded"), {
            statusCode: 409, code: "PARTICIPATION_LIMIT_EXCEEDED", position, category
        });
    }
}

// Counts exclude the entire source draft. Each unique identity contributes one role.
export function assertCapacity(policy, counts, previous, proposed, strict) {
    const prior = new Map(previous.map(row => [row.lookup.toString("hex"), row.position === 0]));
    for (const { position, lookup } of [...proposed].sort((a,b) => a.position - b.position)) {
        const key = lookup.toString("hex");
        const buyer = position === 0;
        const { customer = 0, guarantor = 0 } = counts.get(key) ?? {};
        if (strict || prior.get(key) !== buyer) {
            if (buyer) requireCapacity(policy.maxCustomerParticipation, customer, position, "customer");
            else requireCapacity(policy.maxGuarantorParticipation, guarantor, position, "guarantor");
        }
        if (strict || !prior.has(key)) {
            requireCapacity(policy.maxCombinedParticipation, customer + guarantor, position, "combined");
        }
    }
}
