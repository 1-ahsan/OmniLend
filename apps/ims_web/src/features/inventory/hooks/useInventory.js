import { getSession, sessionRevision } from '../../auth/utils/authSession.js';
import usePurchaseData from '../../purchase/hooks/usePurchaseData.js';
import { getInventory, inventoryOptions } from '../services/inventoryService.js';
import { scopedInventory } from '../utils/inventoryScope.js';

async function loadInventory(key) {
    const [revision, kind, filters, unitId] = JSON.parse(key);
    const user = getSession()?.user;
    if (!kind || !user || revision !== sessionRevision()) return null;
    const result = kind === 'options' ? await inventoryOptions() : await getInventory(kind, filters, unitId);
    if (revision !== sessionRevision()) return null;
    return kind === 'options' ? result : scopedInventory(result, kind, filters, unitId);
}

export default function useInventory(kind, filters = {}, unitId) {
    return usePurchaseData(loadInventory, JSON.stringify([sessionRevision(), kind, filters, unitId]));
}
