import { directoryPath } from '../../../shared/utils/navigation.js';
import { useReturnTarget } from '../../../shared/hooks/useDirectoryState.js';

import { useEffect, useState, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, Trash2 } from 'lucide-react';
import AppLayout from '../../../shared/layouts/AppLayout';
import { canChangeProduct } from '../utils/productAccess.js';
import productService from '../services/productService.js';

export default function AddProductPage() {
    return <ProductForm />;
}

export function ProductForm({ id }) {
    if (!canChangeProduct(id ? 'update' : 'create')) {
        return <AppLayout title="Products"><p role="alert">Product write permission unavailable.</p></AppLayout>;
    }
    return <Editor id={id} />;
}

function Editor({ id }) {
    const original = useRef(null);
    const [attempt, setAttempt] = useState(0);
    const navigate = useNavigate();
    const isEdit = Boolean(id);
    const title = isEdit ? 'Edit Product' : 'Add Product';

    const target = useReturnTarget(directoryPath('products'));
    const returnToList = () => navigate(target.to, { state: target.state, replace: true });
    const [fetching, setFetching] = useState(isEdit);

    const [formData, setFormData] = useState({
        name: '',
        company: '',
        model: '',
        isActive: true,
        description: '',
    });

    const [attributes, setAttributes] = useState([
        { key: '', value: '' },
    ]);

    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);
    const [fetchError, setFetchError] = useState('');

    useEffect(() => {
        if (!id) return;

        let cancelled = false;

        const fetchProduct = async () => {
            try {
                setFetching(true);
                setFetchError('');
                const { data } = await productService.getProductById(id);
                if (cancelled) return;

                original.current = data;
                setFormData({
                    name: data.name ?? '',
                    company: data.company ?? '',
                    model: data.model ?? '',
                    description: data.description ?? '',
                    isActive: data.isActive ?? true,
                });

                setAttributes(
                    Object.entries(data.modelAttributes ?? {}).map(
                        ([key, value]) => ({ key, value: typeof value === 'string' ? value : JSON.stringify(value) })
                    )
                );
            } catch (error) {
                if (!cancelled) setFetchError(error.message);
            } finally {
                if (!cancelled) setFetching(false);
            }
        };

        fetchProduct();

        return () => {
            cancelled = true;
        };
    }, [id, attempt]);

    const handleChange = (e) => {
        const { name, value, type, checked } = e.target;

        setFormData((prev) => ({
            ...prev,
            [name]: type === 'checkbox' ? checked : value,
        }));
    };

    const handleAttributeChange = (index, field, value) => {
        const updatedAttributes = [...attributes];

        updatedAttributes[index][field] = value;

        setAttributes(updatedAttributes);
    };

    const addAttribute = () => {
        setAttributes((prev) => [
            ...prev,
            { key: '', value: '' },
        ]);
    };

    const removeAttribute = (index) => {
        setAttributes((prev) =>
            prev.filter((_, i) => i !== index)
        );
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (loading) return;
        setError('');

        if (!formData.name.trim()) {
            setError('Product name is required.');
            return;
        }

        const modelAttributes = Object.create(null);

        for (const attribute of attributes) {
            const key = attribute.key.trim();
            const value = attribute.value.trim();

            if (!key && !value) continue;

            if (!key || !value) {
                setError(
                    'Please complete both fields for each attribute.'
                );
                return;
            }

            if (Object.hasOwn(modelAttributes, key)) {
                setError(`Duplicate attribute: ${key}`);
                return;
            }

            const previous = original.current?.modelAttributes?.[key];
            const displayed = typeof previous === 'string' ? previous : JSON.stringify(previous);
            modelAttributes[key] = displayed === attribute.value ? previous : value;
        }

        const payload = {
            ...formData,
            name: formData.name.trim(),
            company: formData.company.trim(),
            model: formData.model.trim(),
            modelAttributes,
        };

        try {
            setLoading(true);

            if (isEdit) {
                const changes = {};
                for (const [key, value] of Object.entries(payload)) {
                    const previous = original.current[key] ?? (key === 'modelAttributes' ? {} : '');
                    if (JSON.stringify(value) !== JSON.stringify(previous)) changes[key] = value;
                }
                if (Object.keys(changes).length) await productService.updateProduct(id, changes);
            } else {
                await productService.createProduct(payload);
            }

            returnToList();

        } catch (error) {
            setError(error.message);
        } finally {
            setLoading(false);
        }
    };

    if (fetching || fetchError) {
        return (
            <AppLayout title={title}>
                <button
                    onClick={returnToList}
                    className="mb-4 text-sm text-gray-600 hover:text-blue-600"
                >
                    Back to Products
                </button>
                <p className={fetchError ? 'text-sm text-red-600' : 'text-sm text-gray-500'}>
                    {fetchError || 'Loading product...'}
                    {fetchError && <button type="button" onClick={() => setAttempt(value => value + 1)}>Retry</button>}
                </p>
            </AppLayout>
        );
    }

    return (
        <AppLayout title={title}>
            <div className="@container mx-auto max-w-7xl space-y-5">

                <div>
                    <h1 className="text-xl font-semibold text-gray-800">
                        {title}
                    </h1>

                    <p className="text-sm text-gray-500 mt-1">
                        {isEdit
                            ? 'Update product information and its model attributes.'
                            : 'Enter product information and its model attributes.'}
                    </p>
                </div>

                <form
                    onSubmit={handleSubmit}
                    className="bg-white border border-gray-200 rounded-lg p-4 @xl:p-6 space-y-5"
                >
                    <div className="grid grid-cols-1 @xl:grid-cols-2 @4xl:grid-cols-3 gap-4">
                        {[
                            { name: 'name', label: 'Product Name' },
                            { name: 'company', label: 'Company' },
                            { name: 'model', label: 'Model' },
                        ].map((field) => (
                            <div key={field.name} className="space-y-1">
                                <label htmlFor={field.name} className="text-sm font-medium text-gray-700">
                                    {field.label}{field.name === 'name' ? ' *' : ' (optional)'}
                                </label>

                                <input
                                    id={field.name}
                                    name={field.name}
                                    value={formData[field.name]}
                                    onChange={handleChange}
                                    required={field.name === 'name'}
                                    maxLength={field.name === 'name' ? 180 : 120}
                                    className="w-full border border-gray-300 rounded-md px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-blue-500"
                                />
                            </div>
                        ))}
                    </div>

                    <div className="space-y-1">
                        <label htmlFor="description" className="text-sm font-medium text-gray-700">
                            Description
                        </label>

                        <textarea
                            id="description"
                            name="description"
                            value={formData.description}
                            onChange={handleChange}
                            rows={3}
                            className="w-full border border-gray-300 rounded-md px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-blue-500"
                        />
                    </div>

                    <label className="flex items-center gap-2 text-sm text-gray-700">
                        <input
                            type="checkbox"
                            name="isActive"
                            checked={formData.isActive}
                            onChange={handleChange}
                            className="rounded"
                        />
                        Active Product
                    </label>



                    <div className="space-y-3 border-t border-gray-200 pt-5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <h3 className="text-sm font-semibold text-gray-800">
                                Model Attributes
                            </h3>

                            <button
                                type="button"
                                onClick={addAttribute}
                                className="flex items-center gap-1 text-sm text-blue-600 hover:text-blue-700"
                            >
                                <Plus size={16} />
                                Add Attribute
                            </button>
                        </div>

                        {attributes.map((attribute, index) => (
                            <div
                                key={index}
                                className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 @xl:grid-cols-[1fr_1fr_auto] @xl:gap-3"
                            >
                                <input
                                    aria-label={`Attribute name ${index + 1}`}
                                    placeholder="Attribute name"
                                    value={attribute.key}
                                    onChange={(e) =>
                                        handleAttributeChange(
                                            index,
                                            'key',
                                            e.target.value
                                        )
                                    }
                                    className="flex-1 min-w-0 border border-gray-300 rounded-md px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-blue-500"
                                />

                                <input
                                    aria-label={`Attribute value ${index + 1}`}
                                    placeholder="Value"
                                    value={attribute.value}
                                    onChange={(e) =>
                                        handleAttributeChange(
                                            index,
                                            'value',
                                            e.target.value
                                        )
                                    }
                                    className="flex-1 min-w-0 border border-gray-300 rounded-md px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-blue-500"
                                />

                                <button
                                    type="button"
                                    onClick={() => removeAttribute(index)}
                                    className="col-start-2 row-start-1 row-span-2 rounded-md p-2.5 text-gray-500 hover:text-red-600 @xl:col-start-3 @xl:row-span-1"
                                    title="Remove attribute"
                                >
                                    <Trash2 size={17} />
                                </button>
                            </div>
                        ))}
                    </div>

                    {error && (
                        <p className="text-sm text-red-600">
                            {error}
                        </p>
                    )}

                    <div className="flex flex-wrap justify-end gap-3 pt-3 border-t border-gray-200">
                        <button
                            type="button"
                            onClick={returnToList}
                            disabled={loading}
                            className="px-4 py-2 text-sm border border-gray-300 rounded-md hover:bg-gray-50 disabled:opacity-50"
                        >
                            Cancel
                        </button>

                        <button
                            type="submit"
                            disabled={loading}
                            className="px-4 py-2 text-sm bg-blue-600 text-white rounded-md hover:bg-blue-700 disabled:opacity-50"
                        >
                            {loading ? 'Saving...' : isEdit ? 'Update Product' : 'Save Product'}
                        </button>
                    </div>
                </form>
            </div>
        </AppLayout>
    );
}
