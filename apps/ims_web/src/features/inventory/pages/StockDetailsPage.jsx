import { transactionPath } from '../../../shared/utils/navigation.js';
import { BackLink, RecordLink } from '../../../shared/components/RecordLink.jsx';
import { hasPermission } from '../../auth/utils/authSession.js';
import { Link, useParams } from 'react-router-dom';
import AppLayout from '../../../shared/layouts/AppLayout.jsx';
import { productLabel } from '../../purchase/utils/productLabel.js';
import InventoryState from '../components/InventoryState.jsx';
import StockTable from '../components/StockTable.jsx';
import useInventory from '../hooks/useInventory.js';
import { inventoryPath, portal, unitStatus } from '../utils/inventoryScope.js';
import { Directory } from './StockOverviewPage.jsx';

export default function StockDetailsPage() {
    const { stockId, unitId } = useParams();
    const home = inventoryPath();
    const result = useInventory(unitId ? 'detail' : 'summary', { productId: stockId }, unitId);
    const stock = unitId ? result.data : result.data?.rows[0];
    const purchase = unitId && stock && transactionPath('PURCHASE', stock.purchaseId, stock.originBranchId);
    return (
        <AppLayout title={unitId ? 'Serialized Unit' : 'Stock Details'}>
            <div className="space-y-5 text-sm text-gray-800 wrap-anywhere">
                <BackLink fallback={home} />
                {!stock ? <InventoryState result={result} /> : <>
                    <div>
                        <h1 className="text-xl font-semibold">{unitId ? stock.serialNumber : productLabel(stock)}</h1>
                        {hasPermission('product:view') && <RecordLink className="text-blue-700" to={portal() + '/products/' + stock.productId}>
                            View product · {productLabel(stock)}
                        </RecordLink>}
                    </div>
                    {unitId ? <>
                        <dl className="grid gap-4 rounded-lg border border-gray-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-3">
                            {Object.entries({
                                Status: unitStatus(stock), 'Current branch': stock.branchName,
                                IMEIs: stock.imeis.join(', ') || 'None', 'Received (UTC)': stock.receivedAt,
                                'Origin branch': stock.originBranchId === stock.branchId ? stock.branchName : stock.originBranchId,
                                'Unit ID': stock.id, Source: stock.sourceType,
                                Purchase: purchase ? <RecordLink className="text-blue-700" to={purchase}>{stock.purchaseId}</RecordLink> : stock.purchaseId,
                            }).map(([key, value]) => (
                                <div key={key}><dt className="text-gray-500">{key}</dt><dd>{value ?? 'Unavailable'}</dd></div>
                            ))}
                        </dl>
                        <RecordLink className="text-blue-700" to={home + '/' + stock.productId}>View stock for this product</RecordLink>
                    </> : <>
                        <p>Available across all branches · {stock.availableQuantity}</p>
                        <StockTable rows={stock.branches.map(row => ({ ...row, id: row.branchId }))} columns={[
                            ['Branch', row => <Link className="text-blue-700" to={'?view=units&branchId=' + row.id}>{row.branchName}</Link>],
                            ['Available', row => row.availableQuantity],
                        ]} />
                    </>}
                    <Directory key={unitId || stockId} productId={stockId} unitId={unitId} />
                </>}
            </div>
        </AppLayout>
    );
}
