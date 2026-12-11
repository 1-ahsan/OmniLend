import { apiRequest } from "./apiClient";

export async function getAllTenants() {
    return await apiRequest("/api/tenant");
}