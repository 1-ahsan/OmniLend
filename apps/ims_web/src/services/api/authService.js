
import apiRequest from '../api/apiClient.js';
import { ENV } from '../../config/env.js';

const authService = {

    async login(email, password) {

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

        // Store authentication data
        sessionStorage.setItem(
            'accessToken',
            response.data.accessToken
        );

        sessionStorage.setItem(
            'user',
            JSON.stringify(response.data.user)
        );

        return response.data;
    },

};

export default authService;
