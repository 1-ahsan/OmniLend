import { transactionPath } from '../../../shared/utils/navigation.js';
import { RecordLink } from '../../../shared/components/RecordLink.jsx';
import { inventoryPath, label } from '../utils/inventoryScope.js';
import StockTable from './StockTable.jsx';

export default function MovementHistory({ movements, branches, unitId }) {
    const branch = id => id ? branches?.get(id) ?? id : '—';
    return (
        <StockTable rows={movements} columns={[
            ['Date (UTC)', row => row.createdAt.slice(0, 19).replace('T', ' ')],
            ['Movement', row => label(row.movementType)],
            ...(!unitId ? [['Unit', row => (
                <RecordLink className="text-blue-700" to={inventoryPath() + '/units/' + row.unitId}>
                    {row.name} · {row.unitId}
                </RecordLink>
            )]] : []),
            ['From', row => branch(row.fromBranchId)],
            ['To', row => branch(row.toBranchId)],
            ['Status', row => [label(row.previousStatus), label(row.newStatus)].filter(Boolean).join(' → ')],
            ['Transaction', row => {
                const path = transactionPath(row.referenceType, row.referenceId, row.branchId, row.fromBranchId, row.toBranchId);
                const text = [label(row.referenceType), row.referenceId].filter(Boolean).join(' · ');
                return <RecordLink className="text-blue-700" to={path}>{text || 'Unavailable'}</RecordLink>;
            }],
            ['Handled by', row => row.performedBy],
        ]} />
    );
}
