import { useEffect, useState } from 'react';

export default function usePurchaseData(load, id) {
    const [result, setResult] = useState({});
    const [attempt, retry] = useState(0);
    useEffect(() => {
        let current = true;
        Promise.resolve().then(() => current && load(id)).then(
            data => { if (current) setResult({ data, id, attempt }); },
            error => { if (current) setResult({ error: error.message, status: error.status, id, attempt }); }
        );
        return () => { current = false; };
    }, [load, id, attempt]);
    const refresh = () => retry(value => value + 1);
    if (result.attempt !== attempt || result.id !== id) return { loading: true, retry: refresh };
    return { ...result, retry: refresh };
}
