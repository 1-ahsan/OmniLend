export default function TransferTimeline({ events }) {
    return (
        <section className="space-y-3">
            <h2 className="font-semibold">Transfer history</h2>
            {!events ? <p>History unavailable.</p> : !events.length ? <p>No events recorded.</p> : (
                <ol className="divide-y divide-gray-200 rounded-lg border border-gray-200 bg-white">
                    {events.map(event => (
                        <li key={event.version} className="grid gap-1 p-3 sm:grid-cols-3">
                            <time>{event.createdAt}</time>
                            <span className="font-medium">{event.newStatus}</span>
                            <span>{[event.actorId, event.metadata?.resolution?.reason ?? event.metadata?.reason].filter(Boolean).join(' · ')}</span>
                        </li>
                    ))}
                </ol>
            )}
        </section>
    );
}
