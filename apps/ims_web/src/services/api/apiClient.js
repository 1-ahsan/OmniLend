
import { ENV } from '../../config/env';

import { sessionSnapshot, checkRequest, invalidateSession, getSession, isCurrent, setPermissions } from '../../features/auth/utils/authSession.js';

const apiRequest = async (endpoint, options = {}) => {
    const {
        method = 'GET',
        body,
        headers = {},
        auth = true,
    } = options;

    const snapshot = sessionSnapshot();
    checkRequest(snapshot, auth);
    const token = snapshot.token;

    const requestHeaders = {
        ...headers,
    };

    // Automatically attach JWT
    if (auth && token) {
        requestHeaders.Authorization = `Bearer ${token}`;
    }

    // Set Content-Type according to body type
    if (body instanceof URLSearchParams) {
        requestHeaders['Content-Type'] =
            'application/x-www-form-urlencoded';
    } else if (body && !(body instanceof FormData)) {
        requestHeaders['Content-Type'] =
            'application/json';
    }

    try {
        const response = await fetch(
            `${ENV.API_BASE_URL}${endpoint}`,
            {
                method,
                headers: requestHeaders,
                body,
            }
        );

        if (auth && response.status === 401) {
            if (method === 'POST' && endpoint === '/auth/change-password') {
                const body = await response.json().catch(() => null);
                checkRequest(snapshot, true);
                // The backend also uses this message for a concurrent credential change.
                if (body?.message === 'Invalid credentials') {
                    throw Object.assign(new Error('Check your current password and try again.'), {
                        status: 401,
                        code: 'CURRENT_PASSWORD',
                    });
                }
            }
            invalidateSession(snapshot);
            throw Object.assign(new Error('Session expired.'), { status: 401 });
        }

        let result;
        try {
            result = response.status === 204 ? null : await response.json();
        } catch {
            const error = new Error('Unexpected server response. Please try again.');
            error.status = response.status;
            throw error;
        }

        checkRequest(snapshot, auth);
        if (auth && response.status === 403 && result?.message === 'Invalid token purpose.') {
            invalidateSession(snapshot);
        } else if (auth && response.status === 403 && !endpoint.startsWith('/auth/')) {
            refreshPermissions().catch(() => {});
        }

        if (!response.ok || result?.success === false) {
            const error = new Error(
                result?.message || 'Something went wrong.'
            );
            error.status = response.status;
            if (typeof result?.code === 'string') error.code = result.code;
            if (Number.isInteger(result?.position)) error.position = result.position;
            if (typeof result?.category === 'string') error.category = result.category;
            throw error;
        }

        return result;

    } catch (error) {
        if (error instanceof TypeError) {
            throw new Error(
                'Unable to connect to the server. Please try again.'
            );
        }

        throw error;
    }
};

let profileRequest;

export function refreshPermissions() {
    const session = getSession();
    if (!session || session.restricted) return Promise.reject(new Error('Normal access required.'));
    if (profileRequest && isCurrent(profileRequest.snapshot)) return profileRequest.promise;

    const snapshot = sessionSnapshot();
    const promise = apiRequest('/auth/me').then(response => {
        checkRequest(snapshot, true);
        if (response.success !== true || !response.data?.email || !Array.isArray(response.data.permissions)) {
            throw new Error('Invalid profile response.');
        }
        const { branch } = response.data;
        if (branch === undefined || (branch !== null && !branch?.id)) throw new Error('Invalid branch response.');
        if ((branch?.id ?? null) !== session.user.branchId) {
            invalidateSession(snapshot);
            throw new Error('Branch assignment changed. Sign in again.');
        }
        setPermissions(snapshot, response.data.permissions);
        return response.data;
    }).catch(error => {
        setPermissions(snapshot, null, error.message);
        throw error;
    }).finally(() => {
        if (profileRequest?.snapshot === snapshot) profileRequest = null;
    });
    profileRequest = { snapshot, promise };
    return promise;
}

export default apiRequest;
