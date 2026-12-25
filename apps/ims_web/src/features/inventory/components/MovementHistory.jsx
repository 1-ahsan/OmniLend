import { Link } from 'react-router-dom';
import { inventoryPath, label, transactionPath } from '../utils/inventoryScope.js';
import StockTable from './StockTable.jsx';

export default function MovementHistory({ movements, branches, unitId, back }) {
    const branch = id => id ? branches?.get(id) ?? id : '—';
    return (
        <StockTable rows={movements} columns={[
            ['Date (UTC)', row => row.createdAt.slice(0, 19).replace('T', ' ')],
            ['Movement', row => label(row.movementType)],
            ...(!unitId ? [['Unit', row => (
                <Link className="text-blue-700" state={{ back }} to={inventoryPath() + '/units/' + row.unitId}>
                    {row.name} · {row.unitId}
                </Link>
            )]] : []),
            ['From', row => branch(row.fromBranchId)],
            ['To', row => branch(row.toBranchId)],
            ['Status', row => [label(row.previousStatus), label(row.newStatus)].filter(Boolean).join(' → ')],
            ['Transaction', row => {
                const path = transactionPath(row.referenceType, row.referenceId, row.branchId);
                const text = [label(row.referenceType), row.referenceId].filter(Boolean).join(' · ');
                return path ? <Link className="text-blue-700" to={path}>{text}</Link> : text;
            }],
            ['Handled by', row => row.performedBy],
        ]} />
    );
}
