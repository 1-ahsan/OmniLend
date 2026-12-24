import { createHmac,createCipheriv,createDecipheriv,randomBytes } from "node:crypto";
import { IdentityKeys } from "./IdentityKeys.js";
import { check } from "../domain/Person.js";

export class CorrectionKeys extends IdentityKeys {
    payloadKey(version) {
        return createHmac("sha256",this.encryption(version)).update("OmniLend/person/correction").digest();
    }

    binding(tenant,r,version) {
        return Buffer.from([tenant,r.branchId,r.personId,r.id,r.version,r.personVersion,version].join(":"));
    }

    protect(tenant,r,changes) {
        const iv = randomBytes(12);
        const cipher = createCipheriv("aes-256-gcm",this.payloadKey(this.version),iv);
        cipher.setAAD(this.binding(tenant,r,this.version));
        return Buffer.concat([iv,cipher.update(JSON.stringify(changes),"utf8"),cipher.final(),cipher.getAuthTag()]);
    }

    reveal(tenant,r,payload) {
        try {
            const {encrypted,version} = payload;
            const cipher = createDecipheriv("aes-256-gcm",this.payloadKey(version),encrypted.subarray(0,12));
            cipher.setAAD(this.binding(tenant,r,version));
            cipher.setAuthTag(encrypted.subarray(-16));
            return JSON.parse(Buffer.concat([cipher.update(encrypted.subarray(12,-16)),cipher.final()]).toString());
        } catch {
            check(false,503,"Correction protection unavailable");
        }
    }
}
