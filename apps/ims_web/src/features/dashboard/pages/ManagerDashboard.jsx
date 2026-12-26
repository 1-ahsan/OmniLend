import AppLayout from '../../../shared/layouts/AppLayout.jsx';
import DashboardSections from '../components/DashboardSections.jsx';

export default function ManagerDashboard() {
    return (
        <AppLayout title="Manager Dashboard">
            <DashboardSections manager />
        </AppLayout>
    );
}
