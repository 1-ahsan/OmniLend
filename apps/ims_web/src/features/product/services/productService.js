
import { requireAccess, canOpen } from '../../auth/utils/portalAccess.js';
import { hasPermission } from '../../auth/utils/authSession.js';
import apiRequest from '../../../services/api/apiClient.js';

const productService = {
    async createProduct(productData) {
        requireAccess(canOpen('products/add'));
        return await apiRequest('/product', {
            method: 'POST',
            body: JSON.stringify(productData),
        });
    },
    async list(key) {
        const { search, isActive, page } = JSON.parse(key);
        const params = new URLSearchParams({ page, limit: 20 });
        if (search) params.set('search', search);
        if (typeof isActive === 'boolean') params.set('isActive', isActive);
        const { data, pagination } = await apiRequest('/product?' + params);
        if (!Array.isArray(data) || !Number.isSafeInteger(pagination?.total) ||
            !Number.isInteger(pagination.totalPages) || pagination.page !== page) {
            throw new Error('Invalid product directory response.');
        }
        return { rows: data, pagination };
    },
    async getProductById(id) {
        return await apiRequest(`/product/${encodeURIComponent(id)}`, {
            method: 'GET',
        });
    },
    async updateProduct(id, changes) {
        requireAccess(canOpen('products/:id/edit'));
        return apiRequest('/product/' + encodeURIComponent(id), {
            method: 'PUT', body: JSON.stringify(changes),
        });
    },
    async deleteProduct(id) {
        requireAccess(canOpen('products') && hasPermission('product:delete'));
        return await apiRequest(`/product/${encodeURIComponent(id)}`, {
            method: 'DELETE',
        });
    },
};

export default productService;
