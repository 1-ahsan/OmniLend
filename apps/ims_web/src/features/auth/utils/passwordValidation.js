export function passwordRequirements(password, confirmation) {
    return [
        ['At least 12 characters', password.length >= 12],
        ['At most 72 UTF-8 bytes', password.length > 0 && new TextEncoder().encode(password).length <= 72],
        ['At least one letter', /\p{L}/u.test(password)],
        ['At least one number, punctuation character or symbol', /[\p{N}\p{P}\p{S}]/u.test(password)],
        ['Passwords match', password.length > 0 && password === confirmation],
    ];
}
