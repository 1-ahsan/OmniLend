
import { useState } from "react";
import { X, Power } from "lucide-react";
import {
    activateTenant,
    suspendTenant,
} from "../../../services/tenantService.js";

export default function TenantStatusModal({
    tenant,
    onClose,
    onUpdated,
}) {
    const isActive = tenant.status === "active";

    const [reason, setReason] = useState("");
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");

    async function handleSubmit(event) {
        event.preventDefault();

        if (isActive && !reason.trim()) {
            setError("Please provide a reason for suspension.");
            return;
        }

        try {
            setLoading(true);
            setError("");

            if (isActive) {
                await suspendTenant(tenant.id, reason);
            } else {
                await activateTenant(tenant.id);
            }

            onUpdated();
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
                        {isActive ? "Suspend Tenant" : "Activate Tenant"}
                    </h2>

                    <button
                        type="button"
                        onClick={onClose}
                        className="rounded-lg p-2 hover:bg-slate-100"
                    >
                        <X size={20} />
                    </button>
                </div>

                <form onSubmit={handleSubmit} className="space-y-4 p-6">

                    <div className="flex items-start gap-3">
                        <div className={`rounded-full p-2 ${
                            isActive
                                ? "bg-red-100 text-red-600"
                                : "bg-green-100 text-green-600"
                        }`}>
                            <Power size={20} />
                        </div>

                        <div>
                            <p className="font-medium text-text-primary">
                                {tenant.businessName}
                            </p>

                            <p className="mt-1 text-sm text-text-secondary">
                                {isActive
                                    ? "Are you sure you want to suspend this organization?"
                                    : "Are you sure you want to activate this organization?"}
                            </p>
                        </div>
                    </div>

                    {isActive && (
                        <div>
                            <label className="mb-1 block text-sm font-medium">
                                Suspension Reason
                            </label>

                            <textarea
                                value={reason}
                                onChange={(e) => setReason(e.target.value)}
                                rows={3}
                                required
                                placeholder="Enter the reason for suspension..."
                                className="w-full rounded-lg border border-border bg-surface px-3 py-2.5 text-sm outline-none focus:border-brand-500"
                            />
                        </div>
                    )}

                    {error && (
                        <p className="rounded-lg bg-red-50 p-3 text-sm text-red-600">
                            {error}
                        </p>
                    )}

                    <div className="flex justify-end gap-3 border-t border-border pt-4">
                        <button
                            type="button"
                            onClick={onClose}
                            className="rounded-lg border border-border px-4 py-2 text-sm font-medium hover:bg-slate-50"
                        >
                            Cancel
                        </button>

                        <button
                            type="submit"
                            disabled={loading}
                            className={`rounded-lg px-5 py-2 text-sm font-medium text-white disabled:opacity-60 ${
                                isActive
                                    ? "bg-red-600 hover:bg-red-700"
                                    : "bg-green-600 hover:bg-green-700"
                            }`}
                        >
                            {loading
                                ? "Processing..."
                                : isActive
                                    ? "Suspend Tenant"
                                    : "Activate Tenant"}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}
