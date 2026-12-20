const statusColors = {
    pending: 'bg-yellow-100 text-yellow-800',
    approved: 'bg-green-100 text-green-700',
    rejected: 'bg-red-100 text-red-700',
};

export default function PlanStatus({ value }) {
    const status = value?.toLowerCase() || 'unknown';
    const color = statusColors[status] || 'bg-gray-100 text-gray-600';

    return (
        <span className={`px-2 py-1 rounded-full text-xs font-medium capitalize ${color}`}>
            {status}
        </span>
    );
}
