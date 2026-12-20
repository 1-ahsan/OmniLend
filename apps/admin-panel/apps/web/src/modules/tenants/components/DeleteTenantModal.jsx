
import { useState } from "react";
import { X, Trash2 } from "lucide-react";
import { deleteTenant } from "../../../services/tenantService";

export default function DeleteTenantModal({
    tenant,
    onClose,
    onDeleted,
}) {
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");

    async function handleDelete() {
        try {
            setLoading(true);
            setError("");

            await deleteTenant(tenant.id);

            onDeleted();
            onClose();
        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    }

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
            <div className="w-full max-w-md rounded-xl bg-white shadow-xl">

                <div className="flex items-center justify-between border-b border-border px-6 py-4">
                    <h2 className="text-lg font-semibold text-text-primary">
                        Delete Tenant
                    </h2>

                    <button
                        onClick={onClose}
                        className="rounded-lg p-2 hover:bg-slate-100"
                    >
                        <X size={20} />
                    </button>
                </div>

                <div className="space-y-4 p-6">
                    <div className="flex items-start gap-3">
                        <div className="rounded-full bg-red-100 p-2 text-red-600">
                            <Trash2 size={20} />
                        </div>

                        <div>
                            <p className="font-medium text-text-primary">
                                {tenant.businessName}
                            </p>

                            <p className="mt-1 text-sm text-text-secondary">
                                Are you sure you want to delete this tenant?
                                This organization will no longer appear in
                                your tenant list.
                            </p>
                        </div>
                    </div>

                    <p className="text-sm text-red-600">
                        This action cannot be undone from this screen.
                    </p>

                    {error && (
                        <p className="rounded-lg bg-red-50 p-3 text-sm text-red-600">
                            {error}
                        </p>
                    )}

                    <div className="flex justify-end gap-3 border-t border-border pt-4">
                        <button
                            onClick={onClose}
                            disabled={loading}
                            className="rounded-lg border border-border px-4 py-2 text-sm font-medium hover:bg-slate-50"
                        >
                            Cancel
                        </button>

                        <button
                            onClick={handleDelete}
                            disabled={loading}
                            className="rounded-lg bg-red-600 px-5 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-60"
                        >
                            {loading ? "Deleting..." : "Delete Tenant"}
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
}
