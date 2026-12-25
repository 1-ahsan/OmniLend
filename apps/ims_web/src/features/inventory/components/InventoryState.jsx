export default function InventoryState({ result }) {
    if (result.loading) return <p role="status">Loading inventory…</p>;
    if (result.error) return (
        <p role="alert" className="text-red-700">
            {result.error} <button type="button" onClick={result.retry} className="ml-2 text-blue-700">Retry</button>
        </p>
    );
    return <p role="status">No matching inventory records.</p>;
}
