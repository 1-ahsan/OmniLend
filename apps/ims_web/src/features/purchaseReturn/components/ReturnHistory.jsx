import { RecordLink } from '../../../shared/components/RecordLink.jsx';
import { canOpen } from '../../auth/utils/portalAccess.js';
import { useDirectoryState } from '../../../shared/hooks/useDirectoryState.js';
import { Pages } from '../../purchase/components/PurchaseList.jsx';
import { getSession } from '../../auth/utils/authSession.js';
import { useReturns } from '../hooks/useReturns.js';
import ReturnList from './ReturnList.jsx';
import ReturnState from './ReturnState.jsx';

export default function ReturnHistory({ kind, id }) {
    const [page, setPage] = useDirectoryState('returnsPage', 1);
    const result = useReturns('directory', null, { page, [kind + 'Id']: id });
    const base = getSession()?.user.accountType === 'tenant_manager' ? '/manager/purchase-returns/' : '/data-operator/purchase-returns/';
    return (
        <section className="space-y-3">
            <h2 className="font-semibold">Purchase returns</h2>
            {!result.data ? <ReturnState result={result} /> : <>
                {kind === 'purchase' && canOpen('purchase-returns/new') &&
                    <RecordLink className="text-blue-700" to={base + 'new'} state={{ purchaseId: id }}>Create Purchase Return</RecordLink>}
                <ReturnList rows={result.data.rows} base={base} />
                <Pages page={page} setPage={setPage} pagination={result.data.pagination} />
            </>}
        </section>
    );
}
