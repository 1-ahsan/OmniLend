
import SaleDraftShortcuts from '../components/SaleDraftShortcuts.jsx';
import AppLayout from '../../../shared/layouts/AppLayout.jsx';

export default function DataOperatorDashboard() {
    return (
        <AppLayout title="Data Operator Dashboard">
            <div>
                <h1 className="text-xl font-semibold text-gray-800">
                    Welcome, Data Operator
                </h1>

                <p className="text-sm text-gray-500 mt-1">
                    Manage customer information and installment records.
                </p>
                <SaleDraftShortcuts />
            </div>
        </AppLayout>
    );
}
