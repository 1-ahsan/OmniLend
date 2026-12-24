import { createCipheriv,createDecipheriv,createHmac,randomBytes } from "node:crypto";
import { IdentityKeys } from "../../person/infrastructure/IdentityKeys.js";
import { check } from "../../person/domain/Person.js";

export class DraftKeys extends IdentityKeys {
    digest(...values) {
        return createHmac("sha256",this.lookupKey).update(JSON.stringify(["sale-draft",...values])).digest();
    }

    profileKey(version) {
        return createHmac("sha256",this.encryption(version)).update("OmniLend/sale-draft/profile").digest();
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
