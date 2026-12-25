
import apiRequest from '../../../services/api/apiClient.js';

const productService = {
    async createProduct(productData) {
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
        return apiRequest('/product/' + encodeURIComponent(id), {
            method: 'PUT', body: JSON.stringify(changes),
        });
    },
    async deleteProduct(id) {
        return await apiRequest(`/product/${encodeURIComponent(id)}`, {
            method: 'DELETE',
        });
    },
};

export default productService;
