import { useDirectoryState } from '../../../shared/hooks/useDirectoryState.js';
import { useEffect } from 'react';
import { hasPermission, sessionRevision } from '../../auth/utils/authSession.js';
import usePurchaseData from '../../purchase/hooks/usePurchaseData.js';
import productService from '../services/productService.js';

const noProducts = () => null;

export default function useProducts(isActive, directory = false) {
    const [page, setPage] = useDirectoryState(directory && 'page', 1);
    const [search, setQuery] = useDirectoryState(directory && 'search', '');
    const result = usePurchaseData(hasPermission('product:view') ? productService.list : noProducts, JSON.stringify({ revision: sessionRevision(), page, search, isActive }));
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
