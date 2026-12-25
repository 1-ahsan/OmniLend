import { Link, useLocation, useParams } from 'react-router-dom';
import AppLayout from '../../../shared/layouts/AppLayout.jsx';
import { productLabel } from '../../purchase/utils/productLabel.js';
import InventoryState from '../components/InventoryState.jsx';
import StockTable from '../components/StockTable.jsx';
import useInventory from '../hooks/useInventory.js';
import { inventoryPath, portal, transactionPath, unitStatus } from '../utils/inventoryScope.js';
import { Directory } from './StockOverviewPage.jsx';

export default function StockDetailsPage() {
    const { stockId, unitId } = useParams();
    const { state } = useLocation();
    const home = inventoryPath();
    const back = typeof state?.back === 'string' && state.back.startsWith(home) ? state.back : home;
    const result = useInventory(unitId ? 'detail' : 'summary', { productId: stockId }, unitId);
    const stock = unitId ? result.data : result.data?.rows[0];
    const purchase = unitId && stock && transactionPath('PURCHASE', stock.purchaseId, stock.originBranchId);
    return (
        <AppLayout title={unitId ? 'Serialized Unit' : 'Stock Details'}>
            <div className="space-y-5 text-sm text-gray-800 wrap-anywhere">
                <Link to={back} className="text-blue-700">Back to inventory</Link>
                {!stock ? <InventoryState result={result} /> : <>
                    <div>
                        <h1 className="text-xl font-semibold">{unitId ? stock.serialNumber : productLabel(stock)}</h1>
                        <Link className="text-blue-700" to={portal() + '/products/' + stock.productId}>
                            View product · {productLabel(stock)}
                        </Link>
                    </div>
                    {unitId ? <>
                        <dl className="grid gap-4 rounded-lg border border-gray-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-3">
                            {Object.entries({
                                Status: unitStatus(stock), 'Current branch': stock.branchName,
                                IMEIs: stock.imeis.join(', ') || 'None', 'Received (UTC)': stock.receivedAt,
                                'Origin branch': stock.originBranchId === stock.branchId ? stock.branchName : stock.originBranchId,
                                'Unit ID': stock.id, Source: stock.sourceType,
                                Purchase: purchase ? <Link className="text-blue-700" to={purchase}>{stock.purchaseId}</Link> : stock.purchaseId,
                            }).map(([key, value]) => (
                                <div key={key}><dt className="text-gray-500">{key}</dt><dd>{value ?? 'Unavailable'}</dd></div>
                            ))}
                        </dl>
                        <Link className="text-blue-700" to={home + '/' + stock.productId}>View stock for this product</Link>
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
