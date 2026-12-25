const field = 'min-w-0 rounded-md border border-gray-300 bg-white px-3 py-2';

export function Pages({ page, setPage, pagination }) {
    if (page === 1 && pagination.totalPages <= 1) return null;
    return (
        <nav className="flex flex-wrap items-center gap-3">
            <button type="button" className={field} disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</button>
            <span>Page {page} · {pagination.total} records</span>
            <button type="button" className={field} disabled={page >= pagination.totalPages} onClick={() => setPage(page + 1)}>Next</button>
        </nav>
    );
}
