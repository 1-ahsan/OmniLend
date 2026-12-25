export class LoginUser {
  constructor({
    authRepository,
    passwordService,
    tokenService,
    authorizationService,
  }) {
    this.authRepository = authRepository;
    this.passwordService = passwordService;
    this.authorizationService = authorizationService;
    this.tokenService = tokenService;
  }

  async execute({ email, password }) {

    const user = await this.authRepository.findByEmail(email);
    if (!user || !user.isActive() || !await this.passwordService.compare(password, user.passwordHash)) {
      throw new Error("INVALID_CREDENTIALS");
    }
    if (!await this.authRepository.updateLastLogin(user.id, user.tokenVersion)) {
      throw new Error("INVALID_CREDENTIALS");
    }
    const permissions = user.mustChangePassword
      ? []
      : await this.authorizationService.getEffectivePermissions(user.id);
    return { ...this.tokenService.credentials(user), permissions };
  }
}
