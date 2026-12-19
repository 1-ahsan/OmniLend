import { useParams } from 'react-router-dom';
import { ProductForm } from './AddProductPage.jsx';

export default function EditProductPage() {
    const { id } = useParams();

    return <ProductForm key={id} id={id} />;
}
