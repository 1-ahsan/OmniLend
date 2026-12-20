
import { Eye, Pencil, Power, Trash2 } from "lucide-react";

export default function TenantTable({ tenants, onView, onEdit, onToggleStatus, onDelete }) {
    return (
        <div className="overflow-x-auto rounded-xl border border-border bg-surface">
            <table className="w-full text-left text-sm">

                <thead className="border-b border-border bg-slate-50">
                    <tr>
                        <th className="px-5 py-4">Organization</th>
                        <th className="px-5 py-4">Owner</th>
                        <th className="px-5 py-4">Email</th>
                        <th className="px-5 py-4">Package</th>
                        <th className="px-5 py-4">Status</th>
                        <th className="px-5 py-4">Actions</th>
                    </tr>
                </thead>

                <tbody className="divide-y divide-border">
                    {tenants.map((tenant) => {
                        const isActive = tenant.status === "ACTIVE";

                        return (
                            <tr key={tenant.id} className="hover:bg-slate-50">

                                <td className="px-5 py-4 font-medium text-text-primary">
                                    {tenant.businessName}
                                </td>

                                <td className="px-5 py-4">
                                    {tenant.ownerName}
                                </td>

                                <td className="px-5 py-4">
                                    {tenant.email}
                                </td>

                                <td className="px-5 py-4">
                                    {tenant.packageType}
                                </td>

                                <td className="px-5 py-4">
                                    <span className={`rounded-full px-3 py-1 text-xs font-medium ${
                                        isActive
                                            ? "bg-green-100 text-green-700"
                                            : "bg-red-100 text-red-700"
                                    }`}>
                                        {tenant.status}
                                    </span>
                                </td>

                                <td className="px-5 py-4">
                                    <div className="flex items-center gap-2">

                                        <button onClick={() => onView(tenant)} title="View">
                                            <Eye size={17} />
                                        </button>

                                        <button onClick={() => onEdit(tenant)} title="Edit">
                                            <Pencil size={17} />
                                        </button>

                                        <button onClick={() => onToggleStatus(tenant)} title="Activate/Suspend">
                                            <Power size={17} />
                                        </button>

                                        <button onClick={() => onDelete(tenant)} title="Delete">
                                            <Trash2 size={17} />
                                        </button>

                                    </div>
                                </td>

                            </tr>
                        );
                    })}

                    {tenants.length === 0 && (
                        <tr>
                            <td colSpan="6" className="px-5 py-10 text-center text-text-secondary">
                                No tenants found.
                            </td>
                        </tr>
                    )}
                </tbody>

            </table>
        </div>
    );
}
