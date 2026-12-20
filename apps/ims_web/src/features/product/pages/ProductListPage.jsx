
import { useState, useEffect, useRef } from 'react';
import { Search, Plus, Pencil, Trash2, Eye } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import AppLayout from '../../../shared/layouts/AppLayout';
import productService from '../services/productService.js';



export default function ProductListPage() {
    const navigate = useNavigate();

    const [products, setProducts] = useState([]);
    const [search, setSearch] = useState('');
    const [status, setStatus] = useState('all');
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [selectedProduct, setSelectedProduct] = useState(null);
    const [deleting, setDeleting] = useState(false);
    const [deleteError, setDeleteError] = useState('');
    const [success, setSuccess] = useState('');
    const deleteDialog = useRef(null);

    const openDeleteDialog = (product) => {
        setSelectedProduct(product);
        setDeleteError('');
        setSuccess('');
        deleteDialog.current.showModal();
    };

    const handleDelete = async () => {
        if (!selectedProduct || deleting) return;

        try {
            setDeleting(true);
            setDeleteError('');

            await productService.deleteProduct(selectedProduct.id);

            setProducts((prev) =>
                prev.filter((product) => product.id !== selectedProduct.id)
            );

            setSuccess(`Product "${selectedProduct.name}" deleted successfully.`);
            deleteDialog.current.close();
            setSelectedProduct(null);
        } catch (error) {
            const message = error.message || 'Unable to delete product.';

            setDeleteError(
                /foreign key|still referenced|violates.*constraint/i.test(message)
                    ? 'This product cannot be deleted because it is linked to installment plans or other records.'
                    : message
            );
        } finally {
            setDeleting(false);
        }
    };

    useEffect(() => {
        const fetchProducts = async () => {
            try {
                setLoading(true);
                setError('');

                const response = await productService.getAllProducts();

                setProducts(Array.isArray(response.data) ? response.data : []);
            } catch (error) {
                setError(error.message);
            } finally {
                setLoading(false);
            }
        };

        fetchProducts();
    }, []);

    const filteredProducts = products.filter((product) => {
        const matchesSearch =
            (product.name || '').toLowerCase().includes(search.toLowerCase()) ||
            (product.company || '').toLowerCase().includes(search.toLowerCase()) ||
            (product.model || '').toLowerCase().includes(search.toLowerCase());

        const matchesStatus =
            status === 'all' ||
            (status === 'active' && product.isActive) ||
            (status === 'inactive' && !product.isActive);

        return matchesSearch && matchesStatus;
    });

    return (
        <AppLayout title="Products">
            <div className="space-y-5">

                <div>
                    <h1 className="text-xl font-semibold text-gray-800">
                        Products
                    </h1>
                    <p className="text-sm text-gray-500 mt-1">
                        Manage your organization's products and installment plans.
                    </p>
                </div>

                {success && (
                    <p role="status" className="text-sm text-green-700">
                        {success}
                    </p>
                )}

                <div className="flex flex-col sm:flex-row gap-3 sm:items-center sm:justify-between">

                    <div className="flex flex-1 gap-3">
                        <div className="relative flex-1 max-w-md">
                            <Search
                                size={18}
                                className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
                            />

                            <input
                                type="text"
                                placeholder="Search products..."
                                value={search}
                                onChange={(e) => setSearch(e.target.value)}
                                className="w-full border border-gray-300 rounded-md pl-10 pr-3 py-2 text-sm outline-none focus:ring-2 focus:ring-blue-500"
                            />
                        </div>

                        <select
                            value={status}
                            onChange={(e) => setStatus(e.target.value)}
                            className="border border-gray-300 rounded-md px-3 py-2 text-sm bg-white outline-none"
                        >
                            <option value="all">All Status</option>
                            <option value="active">Active</option>
                            <option value="inactive">Inactive</option>
                        </select>
                    </div>

                    <button
                        onClick={() => navigate('add')}
                        className="flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-md text-sm"
                    >
                        <Plus size={17} />
                        Add Product
                    </button>
                </div>

                <div className="bg-white border border-gray-200 rounded-lg overflow-hidden">
                    <div className="overflow-x-auto">
                        <table className="w-full text-sm text-left">
                            <thead className="bg-gray-50 text-gray-600 border-b border-gray-200">
                                <tr>
                                    <th className="px-5 py-3 font-medium">Product Name</th>
                                    <th className="px-5 py-3 font-medium">Company</th>
                                    <th className="px-5 py-3 font-medium">Model</th>
                                    <th className="px-5 py-3 font-medium">Status</th>
                                    <th className="px-5 py-3 font-medium text-right">Actions</th>
                                </tr>
                            </thead>

                            <tbody className="divide-y divide-gray-100">
                                {loading ? (
                                    <tr>
                                        <td colSpan="5" className="px-5 py-10 text-center text-gray-500">
                                            Loading products...
                                        </td>
                                    </tr>
                                ) : error ? (
                                    <tr>
                                        <td colSpan="5" className="px-5 py-10 text-center text-red-600">
                                            {error}
                                        </td>
                                    </tr>
                                ) : filteredProducts.length > 0 ? (
                                    filteredProducts.map((product) => (
                                        <tr key={product.id} className="hover:bg-gray-50">
                                            <td className="px-5 py-3 font-medium text-gray-800">
                                                {product.name}
                                            </td>

                                            <td className="px-5 py-3 text-gray-600">
                                                {product.company}
                                            </td>

                                            <td className="px-5 py-3 text-gray-600">
                                                {product.model}
                                            </td>

                                            <td className="px-5 py-3">
                                                <span className={`px-2 py-1 rounded-full text-xs font-medium ${
                                                    product.isActive
                                                        ? 'bg-green-100 text-green-700'
                                                        : 'bg-gray-100 text-gray-600'
                                                }`}>
                                                    {product.isActive ? 'Active' : 'Inactive'}
                                                </span>
                                            </td>

                                            <td className="px-5 py-3">
                                                <div className="flex justify-end items-center gap-3">
                                                    <button 
                                                        title="View" 
                                                        onClick={() => navigate(String(product.id))}
                                                        className="text-gray-500 hover:text-blue-600">
                                                        <Eye size={17} />
                                                    </button>

                                                    <button
                                                        title="Edit"
                                                        onClick={() => navigate(`${product.id}/edit`)}
                                                        className="text-gray-500 hover:text-blue-600"
                                                    >
                                                        <Pencil size={17} />
                                                    </button>

                                                    <button
                                                        title="Delete"
                                                        onClick={() => openDeleteDialog(product)}
                                                        className="text-gray-500 hover:text-red-600"
                                                    >
                                                        <Trash2 size={17} />
                                                    </button>
                                                </div>
                                            </td>
                                        </tr>
                                    ))
                                ) : (
                                    <tr>
                                        <td colSpan="5" className="px-5 py-10 text-center text-gray-500">
                                            No products found.
                                        </td>
                                    </tr>
                                )}
                            </tbody>
                        </table>
                    </div>

                    <div className="px-5 py-3 border-t border-gray-200 text-sm text-gray-500">
                        Showing {filteredProducts.length} products
                    </div>
                </div>
                <dialog
                    ref={deleteDialog}
                    aria-labelledby="delete-product-title"
                    onCancel={(e) => {
                        if (deleting) e.preventDefault();
                    }}
                    className="m-auto w-full max-w-md rounded-lg bg-white p-6 backdrop:bg-black/40"
                >
                    <h2 id="delete-product-title" className="text-lg font-semibold text-gray-800">
                        Delete Product
                    </h2>

                    <p className="mt-3 text-sm text-gray-600">
                        Are you sure you want to delete{' '}
                        <strong>{selectedProduct?.name}</strong>?
                        This action cannot be undone.
                    </p>

                    {deleteError && (
                        <p role="alert" className="mt-3 text-sm text-red-600">
                            {deleteError}
                        </p>
                    )}

                    <div className="mt-6 flex justify-end gap-3">
                        <button
                            type="button"
                            disabled={deleting}
                            onClick={() => deleteDialog.current.close()}
                            className="px-4 py-2 text-sm border border-gray-300 rounded-md hover:bg-gray-50 disabled:opacity-50"
                        >
                            Cancel
                        </button>
                        <button
                            type="button"
                            disabled={deleting}
                            onClick={handleDelete}
                            className="px-4 py-2 text-sm bg-red-600 text-white rounded-md hover:bg-red-700 disabled:opacity-50"
                        >
                            {deleting ? 'Deleting...' : 'Delete Product'}
                        </button>
                    </div>
                </dialog>
            </div>
        </AppLayout>
    );
}