import { getSession } from '../../features/auth/utils/authSession.js';
import { canOpen, canVisit } from '../../features/auth/utils/portalAccess.js';

export function homePath() {
    return getSession()?.destination ?? '/login';
}

export function directoryPath(page) {
    return !getSession()?.restricted && canOpen(page) ? homePath() + '/' + page : homePath();
}

export function validReference(id) {
    return typeof id === 'string' && /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id);
}

export function transactionPath(type, id, branchId, fromBranchId, toBranchId) {
    const session = getSession();
    if (session?.restricted) return null;
    const user = session?.user;
    if (!validReference(id) || !user?.branchId || user.accountType !== 'tenant_manager') return null;
    // Movement actors and allocation creators do not establish ownership of the linked document.
    if (type === 'STOCK_TRANSFER') {
        if (![fromBranchId, toBranchId].includes(user.branchId)) return null;
    } else if (branchId !== user.branchId) return null;
    const pages = { PURCHASE: 'purchases', PURCHASE_RETURN: 'purchase-returns',
        VENDOR_PAYMENT: 'vendor-payments', STOCK_TRANSFER: 'stock-transfers' };
    if (!Object.hasOwn(pages, type) || !canOpen(pages[type] + '/:id')) return null;
    return homePath() + '/' + pages[type] + '/' + id;
}

export function returnPath(path) {
    if (getSession()?.restricted || typeof path !== 'string' || !path.startsWith(homePath() + '/') || /[\\#]/.test(path)) return null;
    const [pathname] = path.split('?');
    const parts = pathname.split('/');
    if (parts.length > 4 && !(parts.length === 5 && parts[2] === 'stock-overview' && parts[3] === 'units')) return null;
    if (['new', 'register', 'add'].includes(parts[3])) return null;
    if (parts.length > 3) {
        if (!validReference(parts.at(-1))) return null;
        parts[parts.length - 1] = parts[2] === 'stock-overview' ? (parts.length === 5 ? ':unitId' : ':stockId') : ':id';
    }
    const pattern = parts.join('/');
    if (!canVisit(pattern) || (path.includes('?') && parts[2] !== 'stock-overview')) return null;
    return path;
}
