
import { apiRequest } from "../../../services/apiClient.js";

export const getDashboardOverview = async () => {
    const response = await apiRequest("/api/tenant/overview");

    return response.data;
};
