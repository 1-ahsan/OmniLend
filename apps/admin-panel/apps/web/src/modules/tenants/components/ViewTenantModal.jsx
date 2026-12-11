
import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { getTenantById } from "../../../services/tenantService.js";

export default function ViewTenantModal({ tenantId, onClose }) {
    const [tenant, setTenant] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    useEffect(() => {
        async function fetchTenant() {
            try {
                const response = await getTenantById(tenantId);
                setTenant(response.data);
            } catch (err) {
                setError(err.message);
            } finally {
                setLoading(false);
            }
        }

        fetchTenant();
    }, [tenantId]);

    function formatDate(value) {
        if (!value) return "Not available";

        return new Date(value).toLocaleDateString();
    }

    function Detail({ label, value }) {
        return (
            <div>
                <p className="text-xs text-text-secondary">{label}</p>
                <p className="mt-1 text-sm font-medium text-text-primary break-words">
                    {value || "Not available"}
                </p>
            </div>
        );
    }

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
            <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl bg-white shadow-xl">

                <div className="flex items-center justify-between border-b border-border px-6 py-4">
                    <div>
                        <h2 className="text-lg font-semibold text-text-primary">
                            Tenant Details
                        </h2>
                        <p className="mt-1 text-sm text-text-secondary">
                            View organization information.
                        </p>
                    </div>

                    <button
                        onClick={onClose}
                        className="rounded-lg p-2 hover:bg-slate-100"
                    >
                        <X size={20} />
                    </button>
                </div>

                <div className="p-6">
                    {loading ? (
                        <p className="py-10 text-center text-text-secondary">
                            Loading tenant details...
                        </p>
                    ) : error ? (
                        <p className="py-10 text-center text-red-600">
                            {error}
                        </p>
                    ) : tenant ? (
                        <div className="space-y-6">

                            <section>
                                <h3 className="mb-4 font-semibold text-text-primary">
                                    Business Information
                                </h3>

                                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                    <Detail
                                        label="Business Name"
                                        value={tenant.businessName}
                                    />
                                    <Detail
                                        label="Package"
                                        value={tenant.packageType}
                                    />
                                    <Detail
                                        label="Status"
                                        value={tenant.status}
                                    />
                                    <Detail
                                        label="Head Office Address"
                                        value={tenant.headOfficeAddress}
                                    />
                                </div>
                            </section>

                            <section className="border-t border-border pt-5">
                                <h3 className="mb-4 font-semibold text-text-primary">
                                    Owner Information
                                </h3>

                                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                    <Detail
                                        label="Owner Name"
                                        value={tenant.ownerName}
                                    />
                                    <Detail
                                        label="Email"
                                        value={tenant.email}
                                    />
                                    <Detail
                                        label="Phone"
                                        value={tenant.ownerPhone}
                                    />
                                    <Detail
                                        label="CNIC"
                                        value={tenant.ownerCnic}
                                    />
                                </div>
                            </section>

                            <section className="border-t border-border pt-5">
                                <h3 className="mb-4 font-semibold text-text-primary">
                                    Subscription Information
                                </h3>

                                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                    <Detail
                                        label="Subscription Due"
                                        value={formatDate(tenant.subscriptionDue)}
                                    />
                                    <Detail
                                        label="Created At"
                                        value={formatDate(tenant.createdAt)}
                                    />
                                    <Detail
                                        label="Last Updated"
                                        value={formatDate(tenant.updatedAt)}
                                    />
                                    <Detail
                                        label="Add-on Modules"
                                        value={
                                            tenant.addonModules?.length
                                                ? tenant.addonModules.join(", ")
                                                : "None"
                                        }
                                    />
                                </div>
                            </section>

                        </div>
                    ) : null}
                </div>

                <div className="flex justify-end border-t border-border px-6 py-4">
                    <button
                        onClick={onClose}
                        className="rounded-lg border border-border px-4 py-2 text-sm font-medium hover:bg-slate-50"
                    >
                        Close
                    </button>
                </div>
            </div>
        </div>
    );
}
