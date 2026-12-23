export class IAuthRepository {
  async findByEmail(email) {
    throw new Error("Method findByEmail() must be implemented");
  }

  async selfProfile(actor) { throw new Error("Implement selfProfile"); }
  async session(claims, client, forPassword) { throw new Error("Implement session"); }
  async changePassword(user, hash, client) { throw new Error("Implement changePassword"); }
  async updateLastLogin(userId, version) {
    throw new Error("Method updateLastLogin() must be implemented");
  }
}