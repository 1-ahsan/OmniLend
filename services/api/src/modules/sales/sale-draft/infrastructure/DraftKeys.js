import { createCipheriv,createDecipheriv,createHmac,randomBytes } from "node:crypto";
import { KeyConfiguration } from "../../../../shared/identity-protection/KeyConfiguration.js";
import { check } from "../../../identity/person/domain/Person.js";

export class DraftKeys {
    #configuration = new KeyConfiguration();

    get version() {
        return this.#configuration.version;
    }

    digest(...values) {
        return createHmac("sha256",this.#configuration.lookupKey).update(JSON.stringify(["sale-draft",...values])).digest();
    }

    profileKey(version) {
        return createHmac("sha256",this.#configuration.encryption(version)).update("OmniLend/sale-draft/profile").digest();
    }

    protect(scope,profile) {
        const iv = randomBytes(12);
        const cipher = createCipheriv("aes-256-gcm",this.profileKey(this.version),iv);
        cipher.setAAD(this.digest(...scope,this.version));
        return Buffer.concat([iv,cipher.update(JSON.stringify(profile),"utf8"),cipher.final(),cipher.getAuthTag()]);
    }

    reveal(scope,{encrypted,encryptionVersion}) {
        try {
            const decipher = createDecipheriv("aes-256-gcm",this.profileKey(encryptionVersion),encrypted.subarray(0,12));
            decipher.setAAD(this.digest(...scope,encryptionVersion));
            decipher.setAuthTag(encrypted.subarray(-16));
            return JSON.parse(Buffer.concat([decipher.update(encrypted.subarray(12,-16)),decipher.final()]).toString());
        } catch {
            check(false,503,"Draft protection unavailable");
        }
    }
}
