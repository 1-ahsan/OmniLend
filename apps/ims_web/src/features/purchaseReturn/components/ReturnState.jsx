export default function ReturnState({ result }) {
    if (result.loading) return <p role="status">Loading purchase returns…</p>;
    if (!result.error) return <p role="status">A branch assignment is required.</p>;
    return (
        <p role="alert" className="text-red-700">{result.error}
            <button type="button" className="ml-2 text-blue-700" onClick={result.retry}>Retry</button>
        </p>
    );
}
