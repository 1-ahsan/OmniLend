import { useEffect, useRef } from 'react';

export default function PlanDialog({ title, onCancel, children }) {
    const dialog = useRef(null);

    useEffect(() => {
        const modal = dialog.current;
        modal.showModal();
        return () => modal.close();
    }, []);

    return (
        <dialog
            ref={dialog}
            aria-label={title}
            className="m-auto w-full max-w-md rounded-lg p-6 shadow-xl backdrop:bg-black/40"
            onCancel={event => {
                event.preventDefault();
                onCancel();
            }}
        >
            <h2 className="text-lg font-semibold text-gray-800 mb-4">{title}</h2>
            {children}
        </dialog>
    );
}
