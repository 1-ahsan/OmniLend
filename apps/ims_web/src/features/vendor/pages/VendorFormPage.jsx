import { useParams } from 'react-router-dom';
import AppLayout from '../../../shared/layouts/AppLayout.jsx';
import VendorRecord from '../components/VendorRecord.jsx';
import VendorForm from '../components/VendorForm.jsx';

export default function VendorFormPage() {
    const { id } = useParams();
    const title = id ? 'Edit Vendor' : 'Register Vendor';
    return (
        <AppLayout title={title}>
            <VendorRecord>
                {vendor => <VendorForm key={id} title={title} vendor={vendor} />}
            </VendorRecord>
        </AppLayout>
    );
}
