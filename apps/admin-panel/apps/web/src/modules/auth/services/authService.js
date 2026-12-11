
import { apiRequest } from "../../../services/apiClient.js";

export async function login(email, password) {
    const response = await apiRequest("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({
            email,
            password,
        }),
    });

    const { accessToken, user } = response.data;

    // Only allow platform administrators.
    if (user.accountType !== "platform_admin") {
        throw new Error("You are not authorized to access this panel.");
    }

    // Store the authenticated session.
    sessionStorage.setItem("accessToken", accessToken);
    sessionStorage.setItem("user", JSON.stringify(user));

    return user;
}

export function logout() {
    sessionStorage.removeItem("accessToken");
    sessionStorage.removeItem("user");
}

export function getCurrentUser() {
    const user = sessionStorage.getItem("user");

    return user ? JSON.parse(user) : null;
}
