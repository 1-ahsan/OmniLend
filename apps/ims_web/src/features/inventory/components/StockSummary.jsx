export default function StockSummary({ kind, total, available }) {
    return (
        <dl className="grid grid-cols-2 gap-3 lg:grid-cols-2">
            {Object.entries({
                [kind === 'summary' ? 'Matching products' : kind === 'units' ? 'Matching units' : 'Matching movements']: total,
                ...(available != null && { 'Available units': available }),
            }).map(([label, value]) => (
                <div key={label} className="rounded-lg border border-gray-200 bg-white p-4">
                    <dt className="text-gray-600">{label}</dt>
                    <dd className={value == null ? 'mt-2 text-gray-500' : 'mt-1 text-xl font-semibold'}>
                        {value ?? 'Unavailable'}
                    </dd>
                </div>
            ))}
        </dl>
    );
}
