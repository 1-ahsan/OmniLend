export default function ProductSearch({ products }) {
    const { search, setSearch, page, setPage, pagination, loading, error, retry } = products;
    return (
        <div className="flex flex-wrap items-center gap-3 text-sm">
            <input type="search" aria-label="Search products" maxLength={180} placeholder="Search products"
                value={search} onChange={event => setSearch(event.target.value)}
                className="min-w-0 rounded-md border border-gray-300 bg-white px-3 py-2" />
            {loading && <span role="status">Loading products…</span>}
            {error && <span role="alert">{error} <button type="button" onClick={retry} className="text-blue-700">Retry</button></span>}
            {pagination && <>
                <span>{pagination.total} products</span>
                {page > 1 && <button className="text-blue-700" type="button" onClick={() => setPage(page - 1)}>Previous products</button>}
                {page < pagination.totalPages && <button className="text-blue-700" type="button" onClick={() => setPage(page + 1)}>More products</button>}
            </>}
        </div>
    );
}
