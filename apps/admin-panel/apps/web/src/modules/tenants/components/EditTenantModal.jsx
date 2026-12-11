
import { useEffect, useState } from "react";
import { X } from "lucide-react";
import {
    getTenantById,
    updateTenant,
} from "../../../services/tenantService.js";

const initialForm = {
    businessName: "",
    ownerName: "",
    ownerPhone: "",
    email: "",
    ownerCnic: "",
    headOfficeAddress: "",
    packageType: "BASIC",
    subscriptionDue: "",
    addonModules: [],
};

export default function EditTenantModal({ tenantId, onClose, onUpdated }) {
    const [form, setForm] = useState(initialForm);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");

    useEffect(() => {
        async function fetchTenant() {
            try {
                const response = await getTenantById(tenantId);
                const tenant = response.data;

                setForm({
                    businessName: tenant.businessName || "",
                    ownerName: tenant.ownerName || "",
                    ownerPhone: tenant.ownerPhone || "",
                    email: tenant.email || "",
                    ownerCnic: tenant.ownerCnic || "",
                    headOfficeAddress: tenant.headOfficeAddress || "",
                    packageType: tenant.packageType || "BASIC",
                    subscriptionDue: tenant.subscriptionDue
                        ? String(tenant.subscriptionDue).slice(0, 10)
                        : "",
                    addonModules: tenant.addonModules || [],
                });
            } catch (err) {
                setError(err.message);
            } finally {
                setLoading(false);
            }
        }

        fetchTenant();
    }, [tenantId]);

    function handleChange(event) {
        const { name, value } = event.target;

        setForm((previous) => ({
            ...previous,
            [name]: value,
        }));
    }

    async function handleSubmit(event) {
        event.preventDefault();

        try {
            setSaving(true);
            setError("");

            await updateTenant(tenantId, form);

            onUpdated();
            onClose();
        } catch (err) {
            let message = err.message;

            try {
                const validationErrors = JSON.parse(message);
                message = Object.values(validationErrors).join(", ");
            } catch {
                // Keep the original backend error.
            }

            setError(message);
        } finally {
            setSaving(false);
        }
    }

    const inputClass =
        "w-full rounded-lg border border-border bg-surface px-3 py-2.5 text-sm outline-none focus:border-brand-500";

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
            <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl bg-white shadow-xl">

                <div className="flex items-center justify-between border-b border-border px-6 py-4">
                    <div>
                        <h2 className="text-lg font-semibold text-text-primary">
                            Edit Tenant
                        </h2>
                        <p className="mt-1 text-sm text-text-secondary">
                            Update organization information.
                        </p>
                    </div>

                    <button
                        type="button"
                        onClick={onClose}
                        className="rounded-lg p-2 hover:bg-slate-100"
                    >
                        <X size={20} />
                    </button>
                </div>

                {loading ? (
                    <p className="py-12 text-center text-text-secondary">
                        Loading tenant information...
                    </p>
                ) : (
                    <form onSubmit={handleSubmit} className="space-y-5 p-6">

                        <section>
                            <h3 className="mb-3 font-medium text-text-primary">
                                Business Information
                            </h3>

                            <div className="space-y-3">
                                <div>
                                    <label className="mb-1 block text-sm font-medium">
                                        Business Name
                                    </label>
                                    <input
                                        name="businessName"
                                        value={form.businessName}
                                        onChange={handleChange}
                                        className={inputClass}
                                        required
                                    />
                                </div>

                                <div>
                                    <label className="mb-1 block text-sm font-medium">
                                        Head Office Address
                                    </label>
                                    <textarea
                                        name="headOfficeAddress"
                                        value={form.headOfficeAddress}
                                        onChange={handleChange}
                                        className={inputClass}
                                        rows={2}
                                        required
                                    />
                                </div>
                            </div>
                        </section>

                        <section className="border-t border-border pt-4">
                            <h3 className="mb-3 font-medium text-text-primary">
                                Owner Information
                            </h3>

                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                <div>
                                    <label className="mb-1 block text-sm font-medium">
                                        Owner Name
                                    </label>
                                    <input
                                        name="ownerName"
                                        value={form.ownerName}
                                        onChange={handleChange}
                                        className={inputClass}
                                        required
                                    />
                                </div>

                                <div>
                                    <label className="mb-1 block text-sm font-medium">
                                        Phone Number
                                    </label>
                                    <input
                                        name="ownerPhone"
                                        value={form.ownerPhone}
                                        onChange={handleChange}
                                        className={inputClass}
                                        required
                                    />
                                </div>

                                <div>
                                    <label className="mb-1 block text-sm font-medium">
                                        Email Address
                                    </label>
                                    <input
                                        type="email"
                                        name="email"
                                        value={form.email}
                                        onChange={handleChange}
                                        className={inputClass}
                                        required
                                    />
                                </div>

                                <div>
                                    <label className="mb-1 block text-sm font-medium">
                                        CNIC
                                    </label>
                                    <input
                                        name="ownerCnic"
                                        value={form.ownerCnic}
                                        onChange={handleChange}
                                        className={inputClass}
                                        required
                                    />
                                </div>
                            </div>
                        </section>

                        <section className="border-t border-border pt-4">
                            <h3 className="mb-3 font-medium text-text-primary">
                                Subscription Information
                            </h3>

                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                <div>
                                    <label className="mb-1 block text-sm font-medium">
                                        Package
                                    </label>
                                    <select
                                        name="packageType"
                                        value={form.packageType}
                                        onChange={handleChange}
                                        className={inputClass}
                                    >
                                        <option value="BASIC">Basic</option>
                                        <option value="STANDARD">Standard</option>
                                        <option value="PREMIUM">Premium</option>
                                    </select>
                                </div>

                                <div>
                                    <label className="mb-1 block text-sm font-medium">
                                        Subscription Due Date
                                    </label>
                                    <input
                                        type="date"
                                        name="subscriptionDue"
                                        value={form.subscriptionDue}
                                        onChange={handleChange}
                                        className={inputClass}
                                        required
                                    />
                                </div>
                            </div>
                        </section>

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
                                disabled={saving}
                                className="rounded-lg bg-brand-600 px-5 py-2 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-60"
                            >
                                {saving ? "Saving..." : "Save Changes"}
                            </button>
                        </div>
                    </form>
                )}

                {!loading && error && (
                    <div className="px-6 pb-5 text-right">
                        <button
                            onClick={onClose}
                            className="rounded-lg border border-border px-4 py-2 text-sm"
                        >
                            Close
                        </button>
                    </div>
                )}
            </div>
        </div>
    );
}
