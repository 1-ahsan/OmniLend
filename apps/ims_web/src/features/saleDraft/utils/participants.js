import { validReference } from '../../../shared/utils/navigation.js';
import { fields } from '../../person/utils/correction.js';

export function profileValues(input) {
    const cnic = String(input.cnic ?? '').trim();
    if (!/^(?:\d{13}|\d{5}-\d{7}-\d)$/.test(cnic)) throw new Error('Enter a valid CNIC.');
    const result = { cnic: cnic.replaceAll('-', '') };
    for (const [key, [label, limit]] of Object.entries(fields)) {
        const value = String(input[key] ?? '').trim();
        if (!value && !['name', 'phone', 'address'].includes(key)) continue;
        if (!value || value.length > limit || value.includes('\0')) throw new Error('Check ' + label + '.');
        if (['phone', 'alternatePhone'].includes(key) && (!/^\+?\d+(?:[ -]\d+)*$/.test(value)
            || !/^\+?\d{10,15}$/.test(value.replace(/[ -]/g, '')))) throw new Error('Enter 10–15 phone digits.');
        if (key === 'income' && !/^\d{1,10}(?:\.\d{1,2})?$/.test(value)) throw new Error('Enter a valid income.');
        if (key === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) throw new Error('Enter a valid email.');
        result[key] = value;
    }
    return result;
}

export function assign(people, index, person) {
    const next = [...people];
    next[index] = person;
    const seen = new Set();
    for (const item of next) {
        if (!item) continue;
        const key = item.kind === 'existing' ? item.id.toLowerCase() : item.cnic.replaceAll('-', '');
        if (seen.has(key)) throw new Error('This person is already in the draft.');
        seen.add(key);
    }
    return next;
}

export function draftBody(people, version) {
    if (!people[0]) throw new Error('Add a buyer before saving.');
    const [buyer, ...guarantors] = people.map(person => {
        if (person.kind === 'provisional') return profileValues(person);
        if (person.kind !== 'existing' || !validReference(person.id)) throw new Error('Check participant details.');
        return { personId: person.id };
    });
    return JSON.stringify({ version, buyer, guarantors });
}

export function mustReload(error) {
    return error.status === 409 && error.code !== 'PARTICIPATION_LIMIT_EXCEEDED';
}

export function saveError(error) {
    if (error.code !== 'PARTICIPATION_LIMIT_EXCEEDED' || !Number.isInteger(error.position)) return error.message;
    const who = error.position === 0 ? 'Buyer' : 'Guarantor ' + error.position;
    return who + ' exceeds the ' + error.category + ' participation limit.';
}
