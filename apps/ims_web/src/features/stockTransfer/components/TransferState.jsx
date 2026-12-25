export default function TransferState({ result }) {
    if (result.loading) return <p role="status">Loading stock transfers…</p>;
    if (!result.error) return <p role="status">No transfers available.</p>;
    return (
        <p role="alert" className="text-red-700">{result.error}
            <button type="button" className="ml-2 text-blue-700" onClick={result.retry}>Retry</button>
        </p>
    );
}
