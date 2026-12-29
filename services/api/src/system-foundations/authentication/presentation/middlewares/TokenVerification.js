export function authenticateToken(tokenService, repository, replacementOnly = false, cashAction = null) {
    return async (req, res, next) => {
        const reject = () => res.status(401).json({ success: false, message: "Invalid or expired access token." });
        let claims;
        try {
            const match = /^Bearer (\S+)$/.exec(req.headers.authorization ?? "");
            if (!match) return reject();
            claims = tokenService.verifyAccessToken(match[1]);
        } catch {
            return reject();
        }
        if (!["access", "replace_password"].includes(claims.purpose) ||
            !Number.isInteger(claims.token_version) || !Number.isFinite(claims.exp)) return reject();
        let user = await repository.session(claims);
        if (!user && claims.purpose === "access" && (cashAction === "cancel" || cashAction === "post")) {
            user = await repository.dueOperatorSession(claims);
            if (user && !user.mustChangePassword && cashAction === "post") {
                return res.status(409).json({message:"Operator transfer is due. New cash posting is blocked."});
            }
        }
        if (!user || user.mustChangePassword !== (claims.purpose === "replace_password")) return reject();
        if (user.mustChangePassword !== replacementOnly) {
            return res.status(403).json({ success: false, message: "Invalid token purpose." });
        }
        req.user = { ...user.identity(), token_version: user.tokenVersion, exp: claims.exp };
        next();
    };
}
