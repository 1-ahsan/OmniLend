import { createContext } from 'react';
import { getSession, sessionRevision } from '../../auth/utils/authSession.js';
import usePurchaseData from '../../purchase/hooks/usePurchaseData.js';
import { relatedVendor } from '../../vendor/services/vendorService.js';
import { minorUnits } from '../../purchase/utils/amounts.js';
import { readPayments, readVendorFinance } from '../services/paymentService.js';

export const PaymentQueue = createContext(null);

function requireScope(condition) {
    if (!condition) throw new Error('Financial information is outside your authorized scope.');
}

async function load(key) {
    const [revision, kind, id, filters] = JSON.parse(key);
    if (!kind) return null;
    const user = getSession()?.user;
    requireScope(user?.branchId && revision === sessionRevision());
    const manager = user.accountType === 'tenant_manager';
    const history = kind === 'allocations' || kind === 'corrections';
    if (history || kind === 'queue' || kind === 'review') requireScope(manager);
    const data = await readPayments(kind, id, filters);
    requireScope(revision === sessionRevision());
    const authorized = row => row?.branchId === user.branchId && (manager || row.createdBy === user.id);
    if (kind === 'options') {
        const seen = new Set();
        for (const row of data) {
            requireScope(row.id && !seen.has(row.id) && row.branchId === user.branchId && minorUnits(row.outstanding) > 0n);
            seen.add(row.id);
        }
        return { purchases: data, branch: user.branchId };
    }
    if (kind === 'review' || kind === 'detail') {
        requireScope(authorized(data) && data.id === id && Array.isArray(data.allocations));
        const vendor = await relatedVendor(data.vendorId);
        requireScope(vendor.id === data.vendorId && sessionRevision() === revision);
        return { payment: { ...data, vendor } };
    }
    const { data: rows, pagination } = data;
    if (!Array.isArray(rows) || !Number.isInteger(pagination?.total) || !Number.isInteger(pagination.totalPages)) {
        throw new Error('Invalid payment list response.');
    }
    if (history) return { rows, pagination };
    requireScope(rows.every(authorized));
    if (kind === 'queue') return { totalPending: pagination.total };
    const vendors = new Map();
    await Promise.all([...new Set(rows.map(row => row.vendorId))].map(async vendorId => {
        vendors.set(vendorId, await relatedVendor(vendorId));
    }));
    requireScope(revision === sessionRevision());
    return { rows: rows.map(row => ({ ...row, vendor: vendors.get(row.vendorId) })), pagination };
}

export function loadPaymentCount(revision) {
    return load(JSON.stringify([revision, 'queue', null, {}]));
}

export function usePayments(kind, id, filters = {}) {
    return usePurchaseData(load, JSON.stringify([sessionRevision(), kind, id, filters]));
}

async function loadFinance(key) {
    const [revision, vendorId, resource, page, filters] = JSON.parse(key);
    const user = getSession()?.user;
    requireScope(user?.branchId && revision === sessionRevision());
    requireScope(user.accountType === 'tenant_manager' ||
        (user.accountType === 'tenant_user' && resource === 'outstanding-purchases'));
    const { data, pagination } = await readVendorFinance(vendorId, resource, page, filters);
    requireScope(revision === sessionRevision());
    if (resource === 'balance') {
        requireScope(data?.vendorId === vendorId && Array.isArray(data.branches) &&
            data.branches.every(branch => branch.branchId === user.branchId));
        return data;
    }
    if (!Array.isArray(data) || pagination?.page !== page ||
        !Number.isInteger(pagination.totalPages) || !Number.isInteger(pagination.total)) {
        throw new Error('Invalid vendor transaction response.');
    }
    requireScope(data.every(row => row.branchId === user.branchId));
    return { rows: data, pagination };
}

export function useVendorFinance(vendorId, resource, page = 1, filters = {}) {
    return usePurchaseData(loadFinance, JSON.stringify([sessionRevision(), vendorId, resource, page, filters]));
}
