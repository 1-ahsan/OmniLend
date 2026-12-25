import { hasPermission } from '../../auth/utils/authSession.js';

export function canChangeProduct(action) {
    return hasPermission('product:' + action);
}
