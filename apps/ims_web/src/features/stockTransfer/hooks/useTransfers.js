import { createContext, useEffect } from 'react';
import { sessionRevision } from '../../auth/utils/authSession.js';
import usePurchaseData from '../../purchase/hooks/usePurchaseData.js';
import { readTransfers } from '../services/transferService.js';

export const TransferQueue = createContext(null);

export function loadTransferCount(revision) {
    return readTransfers(JSON.stringify([revision, 'badge', {}]));
}

export function useTransfers(kind, filters = {}) {
    const result = usePurchaseData(readTransfers, JSON.stringify([sessionRevision(), kind, filters]));
    useEffect(() => {
        if (kind !== 'directory' || result.loading) return;
        const refresh = () => result.retry();
        window.addEventListener('focus', refresh);
        return () => window.removeEventListener('focus', refresh);
    }, [kind, result]);
    return result;
}
