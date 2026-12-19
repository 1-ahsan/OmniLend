
import { ENV } from '../../config/env';

const apiRequest = async (endpoint, options = {}) => {
    const {
        method = 'GET',
        body,
        headers = {},
        auth = true,
    } = options;

    const token = sessionStorage.getItem('accessToken');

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

        const result = await response.json();

        if (!response.ok || result.success === false) {
            const error = new Error(
                result.message || 'Something went wrong.'
            );
            error.status = response.status;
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

export default apiRequest;
