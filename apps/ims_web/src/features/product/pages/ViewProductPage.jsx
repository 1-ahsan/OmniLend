
import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { ArrowLeft, Pencil } from 'lucide-react';
import AppLayout from '../../../shared/layouts/AppLayout';
import productService from '../services/productService.js';
import InstallmentPlans from '../components/InstallmentPlans.jsx';

export default function ViewProductPage() {
    const { id } = useParams();
    const navigate = useNavigate();

    const [product, setProduct] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');

    useEffect(() => {
        const fetchProduct = async () => {
            try {
                setLoading(true);
                setError('');

                const response = await productService.getProductById(id);

                setProduct(response.data);
            } catch (error) {
                setError(error.message);
            } finally {
                setLoading(false);
            }
        };

        fetchProduct();
    }, [id]);

    return (
        <AppLayout title="Product Details">
            <div className="space-y-5">

                <button
                    onClick={() => navigate('..', { relative: 'path', replace: true })}
                    className="flex items-center gap-2 text-sm text-gray-600 hover:text-blue-600"
                >
                    <ArrowLeft size={18} />
                    Back to Products
                </button>

                <div className="flex items-center justify-between">
                    <h1 className="text-xl font-semibold text-gray-800">
                        Product Details
                    </h1>
                    {!loading && !error && product && (
                        <button
                            onClick={() => navigate('edit')}
                            className="flex items-center gap-2 px-4 py-2 text-sm bg-blue-600 text-white rounded-md hover:bg-blue-700"
                        >
                            <Pencil size={16} />
                            Edit Product
                        </button>
                    )}
                </div>

                {loading ? (
                    <p className="text-sm text-gray-500">
                        Loading product...
                    </p>
                ) : error ? (
                    <p className="text-sm text-red-600">
                        {error}
                    </p>
                ) : product ? (
                    <div className="bg-white border border-gray-200 rounded-lg p-6 space-y-6">

                        {/* Basic Information */}
                        <div>
                            <h2 className="font-semibold text-gray-800 mb-4">
                                Basic Information
                            </h2>

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">

                                <div>
                                    <p className="text-sm text-gray-500">Product Name</p>
                                    <p className="text-gray-800">{product.name}</p>
                                </div>

                                <div>
                                    <p className="text-sm text-gray-500">Company</p>
                                    <p className="text-gray-800">{product.company}</p>
                                </div>

                                <div>
                                    <p className="text-sm text-gray-500">Model</p>
                                    <p className="text-gray-800">{product.model}</p>
                                </div>

                                <div>
                                    <p className="text-sm text-gray-500 mb-1">Status</p>

                                    <span className={`px-2 py-1 rounded-full text-xs font-medium ${
                                        product.isActive
                                            ? 'bg-green-100 text-green-700'
                                            : 'bg-gray-100 text-gray-600'
                                    }`}>
                                        {product.isActive ? 'Active' : 'Inactive'}
                                    </span>
                                </div>

                                <div className="md:col-span-2">
                                    <p className="text-sm text-gray-500">Description</p>
                                    <p className="text-gray-800 whitespace-pre-wrap">
                                        {product.description || 'No description provided.'}
                                    </p>
                                </div>

                            </div>
                        </div>

                        {/* Model Attributes */}
                        <div className="border-t border-gray-200 pt-5">

                            <h2 className="font-semibold text-gray-800 mb-4">
                                Model Attributes
                            </h2>

                            {Object.keys(product.modelAttributes || {}).length > 0 ? (
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">

                                    {Object.entries(product.modelAttributes).map(([key, value]) => (
                                        <div key={key}>
                                            <p className="text-sm text-gray-500 capitalize">
                                                {key}
                                            </p>
                                            <p className="text-gray-800">
                                                {typeof value === 'object'
                                                    ? JSON.stringify(value)
                                                    : String(value)}
                                            </p>
                                        </div>
                                    ))}

                                </div>
                            ) : (
                                <p className="text-sm text-gray-500">
                                    No model attributes available.
                                </p>
                            )}

                        </div>

                        <InstallmentPlans key={id} productId={id} productName={product.name} isActive={product.isActive} />
                    </div>
                ) : (
                    <p className="text-sm text-gray-500">
                        Product not found.
                    </p>
                )}

            </div>
        </AppLayout>
    );
}
