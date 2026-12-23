
import { useCallback, useEffect, useState } from "react";
import { tenantService } from "../../../services/tenantService";

export default function useTenants() {
    const [tenants, setTenants] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    const fetchTenants = useCallback(async () => {
        try {
            setLoading(true);
            setError("");

            const response = await tenantService.getAll();

            setTenants(response.data || []);
        } catch (err) {
            setError(err.message || "Failed to retrieve tenants.");
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        fetchTenants();
    }, [fetchTenants]);

    const activateTenant = async (id) => {
        await tenantService.activate(id);
        await fetchTenants();
    };

    const suspendTenant = async (id, reason) => {
        await tenantService.suspend(id, reason);
        await fetchTenants();
    };

    const deleteTenant = async (id) => {
        await tenantService.delete(id);
        await fetchTenants();
    };

    return {
        tenants,
        loading,
        error,
        fetchTenants,
        activateTenant,
        suspendTenant,
        deleteTenant,
    };
}
