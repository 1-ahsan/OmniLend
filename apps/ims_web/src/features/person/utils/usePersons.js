import { useEffect, useState } from 'react';

export default function usePersons(load, input) {
    const [result, setResult] = useState(null);
    useEffect(() => {
        let current = true;
        load(input).then(data => {
            if (current) setResult({ data, input });
        }, error => {
            if (current) setResult({ error: error.message, input });
        });
        return () => { current = false; };
    }, [load, input]);
    return result?.input === input ? result : { loading: true };
}
