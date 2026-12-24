import { createCipheriv, createDecipheriv, createHmac, randomBytes } from "node:crypto";
import { check } from "../domain/Person.js";

function available(valid) {
    check(valid, 503, "Identity protection unavailable");
}

function key(name) {
    const raw = process.env[name];
    available(typeof raw === "string" && /^[A-Za-z0-9+/]{43}=$/.test(raw));
    const bytes = Buffer.from(raw,"base64");
    available(bytes.toString("base64") === raw && bytes.length === 32);
    return bytes;
}

const digest = (secret, value) => createHmac("sha256",secret).update(value).digest();

export class IdentityKeys {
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

    checks() {
        return [["lookup",1,this.lookupKey],["encryption",this.version,this.encryptionKey]]
            .map(([purpose,version,secret]) => [purpose,version,digest(secret,"OmniLend/person/key-check")]);
    }

    lookup(tenant,cnic) {
        return digest(this.lookupKey,tenant + ":" + cnic);
    }

    seal(tenant,id,cnic) {
        const iv = randomBytes(12);
        const cipher = createCipheriv("aes-256-gcm",this.encryptionKey,iv);
        cipher.setAAD(Buffer.from([tenant,id,this.version].join(":")));
        return Buffer.concat([iv,cipher.update(cnic,"ascii"),cipher.final(),cipher.getAuthTag()]);
    }

    open(tenant,row) {
        const { encrypted, encryptionVersion:version, id } = row;
        try {
            const cipher = createDecipheriv("aes-256-gcm",this.encryption(version),encrypted.subarray(0,12));
            cipher.setAAD(Buffer.from([tenant,id,version].join(":")));
            cipher.setAuthTag(encrypted.subarray(-16));
            const value = Buffer.concat([cipher.update(encrypted.subarray(12,-16)),cipher.final()]).toString("ascii");
            available(/^\d{13}$/.test(value) && this.lookup(tenant,value).equals(row.lookup));
            return value;
        } catch {
            available(false);
        }
    }
}
