import jwt from "jsonwebtoken";

export class TokenService {

  constructor() {
    this.secret = process.env.JWT_SECRET;

    if (!this.secret) {
      throw new Error("JWT_SECRET is not configured");
    }
  }

  credentials(user) {
    const accessToken = this.generateAccessToken({
      id: user.id, tenantId: user.tenantId, accountType: user.accountType,
      token_version: user.tokenVersion, purpose: user.mustChangePassword ? "replace_password" : "access"
    });
    return { accessToken, mustChangePassword: user.mustChangePassword,
      user: { ...user.identity(), email: user.email,
        fullName: user.fullName, designation: user.designation } };
  }

  generateAccessToken(payload) {
    return jwt.sign(
      payload,
      this.secret,
      {
        expiresIn: process.env.JWT_EXPIRES_IN || "15m",
        algorithm: "HS256",
        issuer: "omnilend-api",
        audience: "omnilend",
      }
    );
  }

  verifyAccessToken(token) {
    return jwt.verify(
      token,
      this.secret,
      {
        algorithms: ["HS256"],
        issuer: "omnilend-api",
        audience: "omnilend",
      }
    );
  }
}