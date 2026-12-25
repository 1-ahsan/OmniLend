export default function PaymentState({ result }) {
    if (result.loading) return <p role="status">Loading payment information…</p>;
    if (result.error) return (
        <p role="alert" className="text-red-700">{result.error}
            <button type="button" onClick={result.retry} className="ml-2 text-blue-700">Retry</button>
        </p>
    );
    return <p role="status">A branch assignment is required.</p>;
}
