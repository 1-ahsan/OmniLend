import apiRequest from '../../../services/api/apiClient.js';
import { validReference } from '../../../shared/utils/navigation.js';
import { canOpen, requireAccess } from '../../auth/utils/portalAccess.js';

export async function getCustomer(id) {
    requireAccess(canOpen('customers/:id'));
    if (!validReference(id)) throw new Error('Invalid customer ID.');
    const { data } = await apiRequest('/customers/' + id);
    if (data?.id !== id.toLowerCase() || !validReference(data.person?.id)
        || typeof data.person.phone !== 'string' || !Number.isFinite(Date.parse(data.establishedAt))) {
        throw new Error('Invalid customer profile.');
    }
    return data;
}
