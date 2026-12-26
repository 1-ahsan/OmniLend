import { canCount, canVisit } from '../../auth/utils/portalAccess.js';

export const categories = [
    ['Installment Plans', '/manager/approvals/plans', 'installment-plan'],
    ['Purchases', '/manager/purchase-approvals', 'purchase'],
    ['Vendor Payments', '/manager/vendor-payment-approvals', 'vendor_payment'],
    ['Purchase Returns', '/manager/purchase-return-approvals', 'purchase_return'],
    ['Stock Transfers', '/manager/stock-transfer-approvals', 'stock_transfer'],
];

export function summarizeApprovals(queues) {
    const items = categories.filter(([, path]) => canVisit(path)).map(([name, path, resource]) => {
        const queue = queues[resource];
        if (!canCount(resource)) return { name, path, reviewOnly: true, pending: null };
        const pending = queue?.data?.totalPending;
        const valid = !queue?.error && Number.isSafeInteger(pending) && pending >= 0;
        const loading = !queue || queue.loading === true;
        const error = !loading && !valid ? queue.error || 'Invalid approval count.' : null;
        return {
            name, path, loading, error, pending: valid && !loading ? pending : null,
            retry: loading ? null : queue?.retry,
        };
    });
    const counted = items.filter(item => !item.reviewOnly);
    const ready = counted.filter(item => item.pending !== null);
    const total = ready.length ? ready.reduce((sum, item) => sum + item.pending, 0) : null;
    return {
        items, total, incomplete: ready.length < counted.length,
        loading: counted.some(item => item.loading),
        failed: counted.some(item => item.error),
    };
}

// A displayed unfiltered page owns its count until the list is closed or filtered.
export function createCounter(load, authorized) {
    let version = 0;
    let following = false;
    let state = { loading: true };
    const listeners = new Set();

    function publish(next) {
        state = next;
        listeners.forEach(listener => listener());
    }

    function retry() {
        if (following || !listeners.size || !authorized()) return;
        const request = ++version;
        publish({ loading: true });
        Promise.resolve().then(async () => {
            if (version !== request || !authorized()) return;
            try {
                const data = await load();
                if (version === request && authorized()) publish({ data });
            } catch (error) {
                if (version === request && authorized()) publish({ error: error.message || 'Queue unavailable.' });
            }
        });
    }

    function subscribe(listener) {
        listeners.add(listener);
        if (listeners.size === 1) retry();
        return () => {
            listeners.delete(listener);
            if (!listeners.size) {
                version++;
                state = { loading: true };
            }
        };
    }

    function follow({ loading, error, total }) {
        if (!authorized()) return;
        following = true;
        version++;
        publish(loading ? { loading: true } : error ? { error } : { data: { totalPending: total } });
        return () => {
            following = false;
            const previous = version;
            queueMicrotask(() => {
                if (version === previous && (state.loading || state.error)) retry();
            });
        };
    }

    return { retry, follow, subscribe, snapshot: () => state };
}
