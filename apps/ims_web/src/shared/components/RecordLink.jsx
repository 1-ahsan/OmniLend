import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useOrigin, useReturnTarget } from '../hooks/useDirectoryState.js';
import { homePath, transactionPath } from '../utils/navigation.js';

export function UnknownRoute() {
    return <Navigate to={homePath()} replace />;
}

export function RecordLink({ to, state, children, ...props }) {
    const origin = useOrigin();
    const navigate = useNavigate();
    if (!to) return children ?? 'Unavailable';
    return <Link {...props} to={to} onClick={event => {
        if (event.button || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
        event.preventDefault();
        navigate(to, { state: { origin: origin(state) } });
    }}>{children}</Link>;
}

export function TransactionLink({ type, id, branchId, children }) {
    return <RecordLink className="text-blue-700" to={transactionPath(type, id, branchId)}>
        {children ?? id ?? 'Unavailable'}
    </RecordLink>;
}

export function BackLink({ fallback, children = 'Back', className = 'text-blue-700' }) {
    const target = useReturnTarget(fallback);
    return <Link {...target} relative="path" replace className={className}>{children}</Link>;
}
