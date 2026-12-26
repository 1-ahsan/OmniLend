
import SaleDraftShortcuts from '../components/SaleDraftShortcuts.jsx';
import AppLayout from '../../../shared/layouts/AppLayout.jsx';

export default function ManagerDashboard() {
    return (
        <AppLayout title="Manager Dashboard">
            <div>
                <h1 className="text-xl font-semibold text-gray-800">
                    Welcome, Manager
                </h1>

                <p className="text-sm text-gray-500 mt-1">
                    Manage your organization's installment operations.
                </p>
                <SaleDraftShortcuts />
            </div>
        </AppLayout>
    );
}
