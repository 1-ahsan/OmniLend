import { requireAccess, canOpen, optionalRead } from '../../auth/utils/portalAccess.js';
import apiRequest from '../../../services/api/apiClient.js';
import { hasPermission, getSession, sessionRevision } from '../../auth/utils/authSession.js';
import { inventoryOptions } from '../../inventory/services/inventoryService.js';
import { allowed, inScope } from '../utils/lifecycle.js';

const root = '/stock-transfers';
const endpoint = id => root + '/' + encodeURIComponent(id);

function manager(revision) {
    const user = getSession()?.user;
    if (revision !== sessionRevision() || !user?.branchId || user.accountType !== 'tenant_manager') {
        throw new Error('Manager access required. Reload this page.');
    }
    return user;
}

async function list(path, filters, revision, complete = false) {
    const rows = [];
    let total;
    for (let page = filters.page || 1; ; page++) {
        manager(revision);
        const params = new URLSearchParams({ limit: complete ? 100 : 20, ...filters, page });
        const { data, pagination } = await apiRequest(path + '?' + params);
        if (!Array.isArray(data) || pagination?.page !== page || !Number.isInteger(pagination.total) ||
            (total !== undefined && total !== pagination.total)) throw new Error('Transfer list changed. Retry.');
        if (!complete) return { rows: data, pagination };
        total = pagination.total;
        rows.push(...data);
        if (page >= pagination.totalPages) {
            if (rows.length !== total || new Set(rows.map(r => r.id ?? r.version)).size !== total) {
                throw new Error('Incomplete transfer list. Retry.');
            }
            return { rows };
        }
        if (!data.length) throw new Error('Incomplete transfer list. Retry.');
    }
}

export async function readTransfers(key) {
    const [revision, kind, filters] = JSON.parse(key);
    if (!kind) return null;
    const user = manager(revision);
    const { id, page, q, status, direction } = filters;
    const path = endpoint(id);
    if (kind === 'eligible') return list(path + '/eligible-units', { page, q }, revision);
    if (kind === 'badge') {
        const { pagination } = await apiRequest(root + '?actionable=true&limit=1');
        if (!Number.isInteger(pagination?.total) || pagination.total < 0) throw new Error('Invalid approval count.');
        return { totalPending: pagination.total };
    }
    if (kind === 'queue' || kind === 'directory') {
        const params = kind === 'queue' ? { actionable: true } : { direction: direction || 'all' };
        if (status) params.status = status;
        if (q) params.q = q;
        const result = await list(root, { ...params, page }, revision);
        if (!result.rows.every(row => inScope(row, user))) throw new Error('Transfer outside branch scope.');
        return result;
    }
    if (kind === 'branches') {
        const { rows } = await list(root + '/source-branches', {}, revision, true);
        return new Map(rows.map(row => [row.id, row.name]));
    }
    const empty = { branches: new Map(), products: new Map() };
    const { branches, products } = kind === 'options' ? await inventoryOptions()
        : hasPermission('inventory:view') ? await optionalRead(inventoryOptions, empty) : empty;
    manager(revision);
    const branch = id => ({ id, name: branches.get(id) || (id === user.branchId ? 'My branch' : id) });
    if (kind === 'options') {
        const { rows } = await list(root + '/source-branches', {}, revision, true);
        return { pairs: rows.map(source => ({
            source, destination: branch(user.branchId),
            lines: [...products.values()].map(product => ({
                product: { ...product, id: product.productId },
                transferable: product.branches.find(b => b.branchId === source.id)?.availableQuantity,
            })).filter(line => line.transferable > 0),
        })) };
    }
    const { data: row } = await apiRequest(path);
    if (row.id !== id || !inScope(row, user)) throw new Error('Transfer outside branch scope.');
    const [history, attempts] = hasPermission('stock_transfer:history') ? await Promise.all(['history', 'receipt-attempts'].map(suffix =>
        optionalRead(() => list(path + '/' + suffix, {}, revision, true), null))) : [];
    return {
        ...row, source: branch(row.sourceBranchId), destination: branch(row.destinationBranchId),
        lines: row.items.map(item => ({
            ...item, product: { ...products.get(item.productId), id: item.productId,
                name: products.get(item.productId)?.name || item.productId },
            units: row.units.filter(unit => unit.productId === item.productId),
        })),
        events: history?.rows, attempts: attempts?.rows ?? [],
    };
}

export async function saveTransfer(record, action, fields, retry, revision) {
    const user = manager(revision);
    requireAccess(record ? allowed(record, user, action) : canOpen('stock-transfers/new'));
    const path = record ? endpoint(record.id) + '/' + action : root;
    const body = JSON.stringify(record ? { version: record.version, ...fields } : fields);
    const signature = JSON.stringify([revision, path, body]);
    if (retry.current?.signature !== signature) retry.current = { signature, key: crypto.randomUUID() };
    const { data } = await apiRequest(path, {
        method: 'POST', headers: { 'Idempotency-Key': retry.current.key }, body,
    });
    manager(revision);
    if (!data?.id || !inScope(data, user)) throw new Error('Check the directory before retrying.');
    return data;
}
