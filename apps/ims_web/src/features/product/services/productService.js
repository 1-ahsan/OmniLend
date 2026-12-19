
import apiRequest from '../../../services/api/apiClient.js';

const productService = {
    async createProduct(productData) {
        return await apiRequest('/product', {
            method: 'POST',
            body: JSON.stringify(productData),
        });
    },
    async getAllProducts() {
        return await apiRequest('/product', {
            method: 'GET',
        });
    },
    async getProductById(id) {
        return await apiRequest(`/product/${id}`, {
            method: 'GET',
        });
    },
    async updateProduct(id, { name, company, model, description, isActive, modelAttributes }) {
        return await apiRequest(`/product/${id}`, {
            method: 'PUT',
            body: JSON.stringify({
                cname: name,
                company,
                model,
                description,
                isActive,
                modelAttributes,
            }),
        });
    },
    async deleteProduct(id) {
        return await apiRequest(`/product/${id}`, {
            method: 'DELETE',
        });
    },
};

export default productService;
