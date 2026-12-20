import { apiRequest } from "./apiClient";

export async function getAllTenants() {
    return await apiRequest("/api/tenant");
}

export async function createTenant(tenantData) {
    return await apiRequest("/api/tenant", {
        method: "POST",
        body: JSON.stringify(tenantData),
    });
}

export async function getTenantById(id) {
    return await apiRequest(`/api/tenant/${id}`);
}

export async function updateTenant(id, tenantData) {
    return await apiRequest(`/api/tenant/${id}`, {
        method: "PUT",
        body: JSON.stringify(tenantData),
    });
}

export async function suspendTenant(id, reason) {
    return await apiRequest(`/api/tenant/${id}/suspend`, {
        method: "PATCH",
        body: JSON.stringify({ reason }),
    });
}

export async function activateTenant(id) {
    return await apiRequest(`/api/tenant/${id}/activate`, {
        method: "PATCH",
    });
}

export async function deleteTenant(id) {
    return await apiRequest(`/api/tenant/${id}`, {
        method: "DELETE",
    });
}