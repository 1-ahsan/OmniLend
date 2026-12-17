const API_BASE_URL = (import.meta.env.VITE_API_URL || '/api').replace(/\/+$/, '');

const TOKEN_KEY = 'omnilend_saas_token';
const USER_KEY = 'omnilend_saas_user';

export const authService = {
  async login(email, password, keepSignedIn = false) {
    let response;
    try {
      response = await fetch(`${API_BASE_URL}/auth/login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          email: email.trim(),
          password,
        }),
        signal: AbortSignal.timeout(10000),


      });
    } catch (networkError) {
      throw new Error(
        'Unable to connect to the server. Please ensure the backend is running at ' +
        API_BASE_URL
      );
    }

    const result = await response.json().catch(() => null);

    if (!response.ok) {
      const apiMessage =
        result?.message === 'INVALID_CREDENTIALS'
          ? 'Invalid email or password.'
          : result?.message;
      const errorMsg =
        apiMessage ||
        (response.status === 401
          ? 'Invalid email or password.'
          : response.status === 400
            ? 'Please enter valid email and password.'
            : 'Login failed. Please try again.');
      throw new Error(errorMsg);
    }

    const authData = result?.data;
    if (!authData?.accessToken || !authData?.user) {
      throw new Error('Authentication response is missing required token or user data.');
    }

    // Role verification: Only platform_admin can access SaaS Admin
    if (authData.user.accountType !== 'platform_admin') {
      throw new Error(
        'Access denied: Only platform administrators are authorized to access this control plane.'
      );
    }

    // Persist session
    const storage = keepSignedIn ? localStorage : sessionStorage;
    const alternateStorage = keepSignedIn ? sessionStorage : localStorage;

    // Clear stale tokens from the other storage
    alternateStorage.removeItem(TOKEN_KEY);
    alternateStorage.removeItem(USER_KEY);

    storage.setItem(TOKEN_KEY, authData.accessToken);
    storage.setItem(USER_KEY, JSON.stringify(authData.user));

    return authData;
  },

  logout() {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    sessionStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem(USER_KEY);
  },

  getStoredToken() {
    return (
      localStorage.getItem(TOKEN_KEY) ||
      sessionStorage.getItem(TOKEN_KEY) ||
      null
    );
  },

  getStoredUser() {
    try {
      const rawUser =
        localStorage.getItem(USER_KEY) ||
        sessionStorage.getItem(USER_KEY);
      return rawUser ? JSON.parse(rawUser) : null;
    } catch {
      return null;
    }
  },

  isAuthenticated() {
    const token = this.getStoredToken();
    const user = this.getStoredUser();
    return Boolean(token && user && user.accountType === 'platform_admin');
  },
};
