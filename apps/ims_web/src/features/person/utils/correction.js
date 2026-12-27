import { getSession, hasPermission } from '../../auth/utils/authSession.js';

export const fields = {
    name: ['Name', 150], fatherName: ['Father’s name', 150], phone: ['Phone', 30],
    alternatePhone: ['Alternate phone', 30], email: ['Email', 255], address: ['Address', 500],
    income: ['Income', 13], occupation: ['Occupation', 100], livingSituation: ['Living situation', 100],
    educationLevel: ['Education', 100], maritalStatus: ['Marital status', 30],
};
export const reasons = ['INACCURATE_INFORMATION', 'INCOMPLETE_INFORMATION', 'REQUESTER_UNAVAILABLE', 'OTHER'];

export function allowed(action) {
    const user = getSession()?.user;
    const manager = user?.accountType === 'tenant_manager';
    const operator = user?.accountType === 'tenant_user';
    const grant = code => hasPermission('person_correction:' + code);
    if (!user?.branchId || !user.employeeId || !hasPermission('person:view')) return false;
    if (action === 'status' || action === 'view') return grant(action);
    if (action === 'create') return operator && grant(action);
    if (!grant('view')) return false;
    if (action === 'withdraw') return operator && grant(action);
    if (action === 'reject') return manager && grant(action);
    if (!grant('view_proposal') || (manager && !grant('review_sensitive'))) return false;
    if (action === 'detail') return manager || operator;
    return ((operator && action === 'update') || (manager && action === 'approve')) && grant(action);
}

export function proposal(form, previous = {}) {
    const changes = {};
    const removeChanges = [];
    for (const [key, [label, max]] of Object.entries(fields)) {
        if (form.has('remove-' + key) && Object.hasOwn(previous, key)) {
            removeChanges.push(key);
            continue;
        }
        const value = String(form.get(key) ?? '').trim();
        if (!value && !Object.hasOwn(previous, key)) continue;
        if (!value || value.length > max || value.includes('\0')) throw new Error('Check ' + label + '.');
        if (key === 'income' && !/^\d{1,10}(?:\.\d{1,2})?$/.test(value)) throw new Error('Enter a valid income.');
        if (key === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) throw new Error('Enter a valid email.');
        if (['phone', 'alternatePhone'].includes(key) && (!/^\+?\d+(?:[ -]\d+)*$/.test(value)
            || !/^\+?\d{10,15}$/.test(value.replace(/[ -]/g, '')))) throw new Error('Enter 10–15 phone digits.');
        if (String(previous[key] ?? '') !== value) changes[key] = value;
    }
    if (Object.keys(changes).length + Object.keys(previous).length <= removeChanges.length)
        throw new Error('Keep at least one proposed change.');
    if (!removeChanges.length && !Object.keys(changes).length) throw new Error('Change at least one field.');
    return { ...(Object.keys(changes).length && { changes }), ...(removeChanges.length && { removeChanges }) };
}
