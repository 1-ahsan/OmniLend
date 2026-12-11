import { useEffect, useState } from "react";
import { Plus, Search } from "lucide-react";

import TenantTable from "../components/TenantTable.jsx";
import { getAllTenants } from "../../../services/tenantService.js";

export default function TenantPage() {
    const [tenants, setTenants] = useState([]);
    const [search, setSearch] = useState("");
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    useEffect(() => {
        async function fetchTenants() {
            try {
                setLoading(true);
                setError("");

                const response = await getAllTenants();

                setTenants(response.data || []);
            } catch (error) {
                setError(error.message);
            } finally {
                setLoading(false);
            }
        }

        fetchTenants();
    }, []);

    const filteredTenants = tenants.filter((tenant) =>
        [
            tenant.businessName,
            tenant.ownerName,
            tenant.email,
        ].some((value) =>
            value?.toLowerCase().includes(search.toLowerCase())
        )
    );

    return (
        <div className="space-y-6">
            <div className="flex items-center justify-between">
                <div>
                    <h1 className="text-2xl font-bold text-text-primary">
                        Tenant Management
                    </h1>
                    <p className="mt-1 text-sm text-text-secondary">
                        Manage all organizations registered on OmniLend.
                    </p>
                </div>

                <button className="flex items-center gap-2 rounded-lg bg-brand-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-brand-700">
                    <Plus size={18} />
                    Add Tenant
                </button>
            </div>

            <div className="relative max-w-md">
                <Search
                    size={18}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-text-secondary"
                />

                <input
                    type="text"
                    placeholder="Search business, owner or email..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    className="w-full rounded-lg border border-border bg-surface py-2.5 pl-10 pr-4 text-sm outline-none focus:border-brand-500"
                />
            </div>

            <div className="space-y-3">
                <h2 className="font-semibold text-text-primary">
                    Registered Organizations
                </h2>

                {loading ? (
                    <p className="py-10 text-center text-text-secondary">
                        Loading tenants...
                    </p>
                ) : error ? (
                    <p className="py-10 text-center text-red-600">
                        {error}
                    </p>
                ) : (
                    <TenantTable
                        tenants={filteredTenants}
                        onView={(tenant) => console.log("View:", tenant)}
                        onEdit={(tenant) => console.log("Edit:", tenant)}
                        onToggleStatus={(tenant) => console.log("Toggle:", tenant)}
                        onDelete={(tenant) => console.log("Delete:", tenant)}
                    />
                )}
            </div>
        </div>
    );
}