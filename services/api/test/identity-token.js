import { TokenService } from "../src/system-foundations/authentication/infrastructure/security/TokenService.js";

// Direct transaction fixtures also carry exp. Sign only the normal login claims for HTTP.
export function identityToken({ id, tenantId, accountType, token_version, purpose }) {
    return new TokenService().generateAccessToken({ id, tenantId, accountType, token_version, purpose });
}
