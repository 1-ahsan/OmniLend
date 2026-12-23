export class LoginUser {
  constructor({
    authRepository,
    passwordService,
    tokenService,
  }) {
    this.authRepository = authRepository;
    this.passwordService = passwordService;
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
    return this.tokenService.credentials(user);
  }
}
