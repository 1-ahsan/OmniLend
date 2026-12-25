export default function StockTable({ rows, columns }) {
    return (
        <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white">
            <table className="block w-full text-left lg:table">
                <thead className="hidden bg-gray-50 text-gray-600 lg:table-header-group">
                    <tr>{columns.map(([label]) => <th key={label} className="p-3 font-medium">{label}</th>)}</tr>
                </thead>
                <tbody className="block divide-y divide-gray-200 lg:table-row-group">
                    {rows.map(row => (
                        <tr key={row.id} className="block space-y-2 p-4 lg:table-row">
                            {columns.map(([label, render]) => (
                                <td key={label} className="grid grid-cols-2 gap-2 align-top wrap-anywhere lg:table-cell lg:p-3">
                                    <span className="text-gray-500 lg:hidden">{label}</span>
                                    <span>{render(row) ?? 'Unavailable'}</span>
                                </td>
                            ))}
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}
