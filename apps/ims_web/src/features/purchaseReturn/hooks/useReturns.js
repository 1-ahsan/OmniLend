import { createContext } from 'react';
import { getSession, sessionRevision } from '../../auth/utils/authSession.js';
import usePurchaseData from '../../purchase/hooks/usePurchaseData.js';
import { readReturns } from '../services/returnService.js';
import { requireScope, validateEligibility } from '../validation/eligibility.js';

import { relatedVendor } from '../../vendor/services/vendorService.js';

export const ReturnQueue = createContext(null);

async function load(key) {
    const [revision, kind, id, filters] = JSON.parse(key);
    if (!kind) return null;
    const user = getSession()?.user;
    requireScope(user?.branchId && sessionRevision() === revision);
    const manager = user.accountType === 'tenant_manager';
    if (['queue', 'review', 'reconciliation'].includes(kind)) requireScope(manager);
    const data = await readReturns(kind, id, filters);
    requireScope(sessionRevision() === revision);
    if (kind === 'options') return validateEligibility(data, user, id);
    if (kind === 'purchases' || kind === 'reconciliation') return data;
    const authorized = row => row?.branchId === user.branchId && (manager || row.createdBy === user.id);
    if (kind === 'detail' || kind === 'review') {
        requireScope(authorized(data) && data.id === id && Array.isArray(data.units));
        const vendor = await relatedVendor(data.vendorId);
        requireScope(vendor.id === data.vendorId && sessionRevision() === revision);
        return { record: { ...data, vendor } };
    }
    const { data: rows, pagination } = data;
    if (!Array.isArray(rows) || !Number.isInteger(pagination?.total) || !Number.isInteger(pagination.totalPages)) {
        throw new Error('Invalid purchase return response.');
    }
    if (kind === 'history') return { rows, pagination };
    requireScope(rows.every(row => authorized(row) && (!filters.purchaseId || row.purchaseId === filters.purchaseId)
        && (!filters.vendorId || row.vendorId === filters.vendorId)));
    if (kind === 'queue') return { totalPending: pagination.total };
    const vendors = new Map();
    await Promise.all([...new Set(rows.map(row => row.vendorId))].map(async vendorId => {
        vendors.set(vendorId, await relatedVendor(vendorId));
    }));
    requireScope(sessionRevision() === revision);
    return { rows: rows.map(row => ({ ...row, vendor: vendors.get(row.vendorId) })), pagination };
}

export function loadReturnCount(revision) {
    return load(JSON.stringify([revision, 'queue', null, {}]));
}

export function useReturns(kind, id, filters = {}) {
    return usePurchaseData(load, JSON.stringify([sessionRevision(), kind, id, filters]));
}
