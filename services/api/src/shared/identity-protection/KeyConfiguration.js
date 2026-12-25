function available(valid) {
    if (!valid) throw Object.assign(new Error("Identity protection unavailable"), { statusCode: 503 });
}

function key(name) {
    const raw = process.env[name];
    available(typeof raw === "string" && /^[A-Za-z0-9+/]{43}=$/.test(raw));
    const bytes = Buffer.from(raw,"base64");
    available(bytes.toString("base64") === raw && bytes.length === 32);
    return bytes;
}

export class KeyConfiguration {
    constructor() {
        this.version = Number(process.env.PERSON_ENCRYPTION_VERSION);
        available(Number.isInteger(this.version) && this.version > 0 && this.version <= 2147483647);
        this.lookupKey = key("PERSON_LOOKUP_KEY_V1");
        this.encryptionKey = this.encryption(this.version);
    }

    encryption(version) {
        const secret = key("PERSON_ENCRYPTION_KEY_V" + version);
        available(!secret.equals(this.lookupKey));
        return secret;
    }
}
