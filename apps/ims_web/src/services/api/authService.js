
import apiRequest, { refreshPermissions } from '../api/apiClient.js';
import { ENV } from '../../config/env.js';

import { clearSession, getSession, saveSession, sessionSnapshot, invalidateSession } from '../../features/auth/utils/authSession.js';

function saveIdentity(data, snapshot, previousUser) {
    const { id, tenantId, employeeId, branchId, accountType, role, email,
        mustChangePassword, fullName, designation } = data?.user ?? {};
    const user = { id, tenantId, employeeId, branchId, accountType, role, email,
        mustChangePassword, fullName, designation };
    return saveSession({ ...data, user }, snapshot, previousUser);
}

const authService = {
    getProfile: refreshPermissions,

    async login(email, password) {

        clearSession();
        const snapshot = sessionSnapshot();
        const body = new URLSearchParams();

        body.append('email', email);
        body.append('password', password);

        const response = await apiRequest(
            ENV.AUTH_LOGIN_ENDPOINT,
            {
                method: 'POST',
                body,
                auth: false,
            }
        );

        if (response?.success !== true) {
            throw new Error('Invalid authentication response.');
        }

        if (!['tenant_manager', 'tenant_user'].includes(response.data?.user?.accountType)) {
            throw new Error('This application does not support your account type.');
        }

        return saveIdentity(response.data, snapshot);
    },

    async changePassword(currentPassword, newPassword) {
        const snapshot = sessionSnapshot();
        const session = getSession();
        if (!session) invalidateSession(snapshot);
        if (!session || session.restricted) throw new Error('Normal access required.');

        const response = await apiRequest('/auth/change-password', {
            method: 'POST',
            body: JSON.stringify({ currentPassword, newPassword }),
        });

        if (response?.success !== true || response.data?.accessToken === snapshot.token) {
            throw new Error('Invalid authentication response.');
        }

        return saveIdentity(response.data, snapshot, session.user);
    },

    async replacePassword(newPassword) {
        const snapshot = sessionSnapshot();
        const session = getSession();
        if (!session) invalidateSession(snapshot);
        if (!session?.restricted) {
            throw Object.assign(new Error('Your replacement session has expired.'), { status: 401 });
        }

        const response = await apiRequest('/auth/replace-password', {
            method: 'POST',
            body: JSON.stringify({ newPassword }),
        });

        if (response?.success !== true) {
            throw new Error('Invalid authentication response.');
        }

        return saveIdentity(response.data, snapshot, session.user);
    },
};

export default authService;
