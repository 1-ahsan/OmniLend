import { Link, useLocation, useParams } from 'react-router-dom';
import useVendors from '../utils/useVendors.js';

export function VendorFeedback({ loading, error, retry }) {
    if (loading) return <p role="status">Loading vendors…</p>;
    return (
        <div role="alert" className="space-y-2 text-sm text-red-700">
            <p>{error}</p>
            {retry && <button type="button" className="underline" onClick={retry}>Try again</button>}
        </div>
    );
}

export default function VendorRecord({ children }) {
    const { id } = useParams();
    const { state, pathname } = useLocation();
    const result = useVendors({ id, enabled: Boolean(id) });
    if (!id) return children();
    if (result.vendor) return children(result.vendor, result.retry);
    return (
        <div className="space-y-4 text-sm">
            <Link className="text-blue-700" to={pathname.split('/vendors/')[0] + '/vendors'} state={state}>Back to Vendors</Link>
            <VendorFeedback {...result} />
        </div>
    );
}
