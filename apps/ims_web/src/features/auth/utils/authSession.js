const identities = {
    tenant_manager: { role: 'MANAGER', dashboard: '/manager' },
    tenant_user: { role: 'DATA_OPERATOR', dashboard: '/data-operator' },
};

let revision = 0;
let expired = false;
let grants = { permissions: null, error: null };

export function permissionState() {
    return grants;
}

function permissionResult(permissions, error = null) {
    const valid = Array.isArray(permissions) && permissions.every(code => typeof code === 'string' && code.length);
    return {
        permissions: valid ? Object.freeze([...new Set(permissions)].sort()) : null,
        error: valid ? null : error || 'Unable to verify permissions.',
    };
}

export function setPermissions(snapshot, permissions, error = null) {
    if (!isCurrent(snapshot)) return;
    const next = permissionResult(permissions, error);
    if (next.error === grants.error && next.permissions?.length === grants.permissions?.length &&
        (!next.permissions || next.permissions.every((code, i) => code === grants.permissions[i]))) return;
    grants = next;
    listeners.forEach(listener => listener());
}

export function hasPermission(code) {
    return grants.permissions?.includes(code) === true;
}

export function hasAnyPermission(codes) {
    return codes.some(hasPermission);
}

export function hasAllPermissions(codes) {
    return grants.permissions !== null && codes.every(hasPermission);
}
const listeners = new Set();

export function subscribeSession(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
}

export function sessionRevision() {
    return revision;
}

export function sessionExpired() {
    return expired;
}

function notifySessionChange(invalid) {
    expired = invalid;
    revision++;
    listeners.forEach(listener => listener());
}

export function clearSession(invalid = false) {
    grants = { permissions: null, error: null };
    sessionStorage.removeItem('accessToken');
    sessionStorage.removeItem('user');
    notifySessionChange(invalid);
}

function decodeClaims(token) {
    const parts = token.split('.');
    if (parts.length !== 3 || parts.some(part => !/^[A-Za-z0-9_-]+$/.test(part))) {
        return null;
    }

    const payload = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const bytes = Uint8Array.from(atob(payload), character => character.charCodeAt(0));
    return JSON.parse(new TextDecoder().decode(bytes));
}

function validateSession(accessToken, user) {
    if (typeof accessToken !== 'string' || !user ||
        !Object.hasOwn(identities, user.accountType)) return null;

    const identity = identities[user.accountType];
    const required = [user.id, user.tenantId, user.employeeId, user.email];
    const validBranch = (typeof user.branchId === 'string' && user.branchId.trim()) ||
        (user.accountType === 'tenant_manager' && user.branchId === null);

    if (required.some(value => typeof value !== 'string' || !value.trim()) ||
        user.role !== identity.role || typeof user.mustChangePassword !== 'boolean' ||
        !validBranch) return null;

    // Decode only for routing. The API verifies the JWT.
    const claims = decodeClaims(accessToken);
    const restricted = user.mustChangePassword;
    if (!claims || claims.id !== user.id || claims.tenantId !== user.tenantId ||
        claims.accountType !== user.accountType ||
        !Number.isInteger(claims.token_version) || !Number.isFinite(claims.exp) ||
        claims.exp * 1000 <= Date.now() ||
        claims.purpose !== (restricted ? 'replace_password' : 'access')) return null;

    return {
        user,
        restricted,
        expiresAt: claims.exp * 1000,
        destination: restricted ? '/replace-password' : identity.dashboard,
    };
}

export function getSession() {
    try {
        const session = validateSession(
            sessionStorage.getItem('accessToken'),
            JSON.parse(sessionStorage.getItem('user') || 'null')
        );
        if (session) session.user.permissions = grants.permissions ?? undefined;
        return session;
    } catch {
        return null;
    }
}

// Bind async work to its original credentials, even if the same token is issued again.
export function sessionSnapshot() {
    return {
        revision,
        token: sessionStorage.getItem('accessToken'),
        identity: sessionStorage.getItem('user'),
    };
}

export function isCurrent(snapshot) {
    return snapshot.revision === revision &&
        snapshot.token === sessionStorage.getItem('accessToken') &&
        snapshot.identity === sessionStorage.getItem('user');
}

export function invalidateSession(snapshot) {
    if (isCurrent(snapshot)) clearSession(true);
}

export function checkRequest(snapshot, authenticated) {
    if (!isCurrent(snapshot)) throw new Error('Session changed.');
    if (authenticated && !getSession()) {
        invalidateSession(snapshot);
        throw new Error('Session expired.');
    }
}

export function saveSession(data, snapshot, previousUser = null) {
    checkRequest(snapshot, Boolean(previousUser));
    let session;
    try {
        session = validateSession(data?.accessToken, data?.user);
    } catch {
        session = null;
    }

    if (!session || data.mustChangePassword !== session.restricted ||
        (previousUser && (
            session.restricted || session.user.id !== previousUser.id ||
            session.user.tenantId !== previousUser.tenantId ||
            session.user.accountType !== previousUser.accountType
        ))) {
        throw new Error('Invalid authentication response.');
    }

    try {
        sessionStorage.setItem('user', JSON.stringify(session.user));
        sessionStorage.setItem('accessToken', data.accessToken);
    } catch {
        clearSession();
        throw new Error('Unable to save your session.');
    }

    grants = permissionResult(session.restricted ? [] : data.permissions);
    notifySessionChange(false);
    return getSession();
}
