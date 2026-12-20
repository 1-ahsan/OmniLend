
import { useCallback, useEffect, useState } from "react";
import { getDashboardOverview } from "../services/dashboardService.js";

export default function useDashboardOverview() {
    const [overview, setOverview] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);

    const fetchOverview = useCallback(async () => {
        try {
            setLoading(true);
            setError(null);

            const data = await getDashboardOverview();
            setOverview(data);

        } catch (err) {
            setError(err.message || "Failed to load dashboard overview");
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        fetchOverview();
    }, [fetchOverview]);

    return {
        overview,
        loading,
        error,
        refresh: fetchOverview,
    };
}
