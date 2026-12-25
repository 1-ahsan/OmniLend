import { createCipheriv, createDecipheriv, createHmac, randomBytes } from "node:crypto";
import { KeyConfiguration } from "../../../../shared/identity-protection/KeyConfiguration.js";
import { check } from "../domain/Person.js";

function available(valid) {
    check(valid, 503, "Identity protection unavailable");
}

const digest = (secret, value) => createHmac("sha256",secret).update(value).digest();

export class IdentityKeys {
    #configuration;

    constructor() {
        this.#configuration = new KeyConfiguration();
        this.version = this.#configuration.version;
        this.lookupKey = this.#configuration.lookupKey;
        this.encryptionKey = this.#configuration.encryptionKey;
    }

    encryption(version) {
        return this.#configuration.encryption(version);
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
