import { canOpen } from '../../auth/utils/portalAccess.js';
import { getSession, isCurrent, sessionSnapshot } from '../../auth/utils/authSession.js';

const unavailable = 'Safe draft creation requires browser storage and Web Locks in a secure context.';

export function recoveryTime(value) {
    const date = new Date(value);
    return value && Number.isFinite(date.getTime()) && date.toISOString() === value
        ? date.toLocaleString() : 'time unavailable';
}

export async function withCreateLock(work) {
    const scope = prefix();
    const snapshot = sessionSnapshot();
    let entered = false;
    try {
        return await navigator.locks.request(scope, { mode: 'exclusive', ifAvailable: true }, lock => {
            entered = true;
            if (!lock) throw new Error('Another draft operation is in progress. Wait for it to finish.');
            if (!isCurrent(snapshot) || prefix() !== scope || !canOpen('sale-drafts/new')) throw new Error('Draft session changed.');
            return work();
        });
    } catch (error) {
        if (!entered) throw new Error(unavailable);
        throw error;
    }
}

function prefix() {
    const user = getSession()?.user;
    if (!user?.tenantId || !user.branchId || !user.id) throw new Error('Draft session unavailable.');
    return 'ims:draft-create:' + JSON.stringify([user.tenantId, user.branchId, user.id]) + ':';
}

export function pendingCreate() {
    const scope = prefix();
    try {
        if (typeof navigator.locks?.request !== 'function') return { unavailable: true };
        for (let i = 0; i < localStorage.length; i++) {
            const key = localStorage.key(i);
            if (key?.startsWith(scope)) return { key, time: localStorage.getItem(key) };
        }
        return null;
    } catch {
        return { unavailable: true };
    }
}

export function reconcileCreate(record) {
    return withCreateLock(() => {
        if (!record?.key?.startsWith(prefix()) || localStorage.getItem(record.key) !== record.time) {
            throw new Error('Draft recovery changed. Review the latest status.');
        }
        localStorage.removeItem(record.key);
    });
}

export function beginCreate(request) {
    const previous = pendingCreate();
    if (previous?.unavailable) throw new Error(unavailable);
    if (previous || request.marker) {
        if (!previous || previous.key !== request.marker) {
            throw new Error('Verify the previous draft outcome before starting a new request.');
        }
        return true;
    }
    // Independent marker, never the replay key or a fingerprint of participant data.
    const key = prefix() + crypto.randomUUID();
    try {
        localStorage.setItem(key, new Date().toISOString());
    } catch {
        throw new Error('Cannot record draft recovery information. No request was sent.');
    }
    request.marker = key;
    return false;
}

export function endCreate(request, resolved) {
    if (resolved) localStorage.removeItem(request.marker);
}
