import StockTable from './StockTable.jsx';

export default function BranchAvailability({ stock, branches, current, tenantAvailable }) {
    const rows = [stock, ...(stock.availability ?? []).filter(row => row.branchId !== stock.branchId)];
    return (
        <section className="space-y-3">
            <h2 className="font-semibold">Branch availability</h2>
            <StockTable rows={rows} columns={[
                ['Branch', row => branches.get(row.branchId).name],
                ['Scope', row => row.branchId === current ? 'Current branch' : 'Other authorized branch'],
                ['Available', row => row.available],
                ['Reserved', row => row.reserved],
                ['Total', row => row.total],
                ...Object.entries({
                    transferable: 'Transferable', awaitingDispatch: 'Awaiting dispatch', inTransit: 'In transit',
                    incoming: 'Incoming', outgoing: 'Outgoing',
                }).filter(([key]) => rows.some(row => row[key] != null))
                    .map(([key, label]) => [label, row => row[key]]),
                ['Availability', row => row.status],
            ]} />
            {tenantAvailable != null && <p>Available across the organization: {tenantAvailable}</p>}
        </section>
    );
}
