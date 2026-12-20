import apiRequest from '../../../services/api/apiClient.js';

const managerService = {
    getManagerById(employeeId) {
        return apiRequest(`/manager/${employeeId}`, { method: 'GET' });
    },
};

export default managerService;
