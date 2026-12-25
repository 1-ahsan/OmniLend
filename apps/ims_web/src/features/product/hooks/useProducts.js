import { useEffect, useState } from 'react';
import { sessionRevision } from '../../auth/utils/authSession.js';
import usePurchaseData from '../../purchase/hooks/usePurchaseData.js';
import productService from '../services/productService.js';

export default function useProducts(isActive) {
    const [page, setPage] = useState(1);
    const [search, setQuery] = useState('');
    const result = usePurchaseData(productService.list, JSON.stringify({ revision: sessionRevision(), page, search, isActive }));
    const { retry } = result;
    useEffect(() => {
        window.addEventListener('focus', retry);
        return () => window.removeEventListener('focus', retry);
    }, [retry]);
    function setSearch(value) {
        setQuery(value);
        setPage(1);
    }
    return { ...result, rows: result.data?.rows ?? [], pagination: result.data?.pagination, page, setPage, search, setSearch };
}
