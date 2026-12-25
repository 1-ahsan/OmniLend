import { useEffect, useState } from 'react';
import { getVendor, searchVendors } from '../services/vendorService.js';

export default function useVendors({
    query = '', status = 'all', page = 1, id, enabled = true,
} = {}) {
    const [result, setResult] = useState({});
    const [attempt, setAttempt] = useState(0);

    const key = JSON.stringify([query, status, page, id, attempt]);

    useEffect(() => {
        if (!enabled) return;
        let current = true;
        const timer = setTimeout(async () => {
            try {
                const data = id
                    ? { vendor: await getVendor(id) }
                    : await searchVendors({ q: query, status, page });
                if (current) setResult({ key, ...data });
            } catch (error) {
                if (current) setResult({ key, error: error.message });
            }
        }, id ? 0 : 250);
        return () => {
            current = false;
            clearTimeout(timer);
        };
    }, [query, status, page, id, enabled, key]);

    if (!enabled) return {};
    if (result.key !== key) return { loading: true };
    return { ...result, retry: () => setAttempt(value => value + 1) };
}
