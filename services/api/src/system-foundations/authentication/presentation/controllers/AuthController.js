export class AuthController {

  constructor(loginUser, changePassword, getSelfProfile) {
    this.getSelfProfile = getSelfProfile;
    this.changePassword = changePassword;
    this.loginUser = loginUser;
  }

  me = async (req, res) => {
    const data = await this.getSelfProfile.execute(req.user);
    res.json({ success: true, message: "Profile retrieved successfully", data });
  };

  change = async (req, res) => {
    res.set("Cache-Control", "no-store");
    const data = await this.changePassword.execute(req.user, req.body ?? {});
    res.json({ success: true, message: "Password changed", data });
  };

  login = async (req, res, next) => {
    try {
      res.set("Cache-Control", "no-store");
      const { email, password } = req.body;

      const result = await this.loginUser.execute({
        email,
        password,
      });

      

      return res.status(200).json({
        success: true,
        message: "Login successful",
        data: result,
      });

    } catch (error) {

      if (
        error.message === "INVALID_CREDENTIALS"
      ) {
        return res.status(401).json({
          success: false,
          message: "INVALID_CREDENTIALS",
        });
      }
      else if (
        error.message === "Invalid email or password"
      ) {
        return res.status(401).json({
          success: false,
          message: "INVALID_CREDENTIALS",
        });
      }

      next(error);
    }
  };
}