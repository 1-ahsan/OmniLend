export const fields = [
    { key: 'name', label: 'Vendor or business name', limit: 150, required: true },
    { key: 'contactPerson', label: 'Contact person', limit: 150, required: true },
    { key: 'phone', label: 'Phone number', type: 'tel', limit: 30, required: true },
    { key: 'address', label: 'Business address', limit: 500, required: true },
    { key: 'alternatePhone', label: 'Alternate phone', type: 'tel', limit: 30 },
    { key: 'email', label: 'Email address', type: 'email', limit: 255 },
    { key: 'city', label: 'City', limit: 100 },
    { key: 'cnicNtn', label: 'CNIC / NTN', limit: 30 },
    { key: 'notes', label: 'Notes', limit: 2000 },
];

export function validateVendor(input, original = {}) {
    const values = {};
    const errors = {};
    for (const { key, label, limit, required } of fields) {
        if (!Object.hasOwn(input, key)) continue;
        const value = input[key].trim();
        if (required && !value) errors[key] = `${label} is required.`;
        if ([...value].length > limit) errors[key] = `${label} must be ${limit} characters or fewer.`;
        if (value.includes('\0')) errors[key] = `${label} contains invalid characters.`;
        if (original?.id && value === (original[key] ?? '')) continue;
        values[key] = value || null;
    }
    for (const key of ['phone', 'alternatePhone']) {
        const phone = values[key];
        if (phone && !errors[key] && (!/^\+?\d+(?:[ -]\d+)*$/.test(phone) ||
            !/^\+?\d{10,15}$/.test(phone.replace(/[ -]/g, '')))) {
            errors[key] = 'Enter 10–15 digits with an optional country code.';
        }
    }
    if (values.email && !errors.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email)) {
        errors.email = 'Enter a valid email address.';
    }
    if (values.cnicNtn && !/^(?:\d{7,8}|\d{13})$/.test(values.cnicNtn.replace(/[ -]/g, ''))) {
        errors.cnicNtn = 'Enter a 7 or 8 digit NTN or a 13 digit CNIC.';
    }
    return { values, errors };
}
