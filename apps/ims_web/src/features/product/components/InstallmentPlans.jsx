import { useEffect, useState } from 'react';
import InstallmentPlanForm from './InstallmentPlanForm.jsx';
import installmentPlanService from '../services/installmentPlanService.js';
import managerService from '../services/managerService.js';
import DeletePlanDialog from './DeletePlanDialog.jsx';
import PlanReviewDialog from './PlanReviewDialog.jsx';
import { canDeletePlan, canEditPlan, canReviewPlan } from '../utils/planAccess.js';
import PlanStatus from './PlanStatus.jsx';
import InstallmentPlanDetails from './InstallmentPlanDetails.jsx';

function PlanTable({ plans, onView, canEdit, onEdit, canDelete, onDelete, canReview, onReview, loadingId }) {
    return (
        <div className="overflow-x-auto rounded-lg border border-gray-200">
            <table aria-label="Installment Plans" className="w-full text-sm text-left">
                <thead className="bg-gray-50 text-gray-600 border-b border-gray-200">
                    <tr>
                        <th className="px-5 py-3 font-medium">Plan Name</th>
                        <th className="px-5 py-3 font-medium">Down Payment</th>
                        <th className="px-5 py-3 font-medium">Monthly Installment</th>
                        <th className="px-5 py-3 font-medium">Number of Installments</th>
                        <th className="px-5 py-3 font-medium">Approval Status</th>
                        <th className="px-5 py-3 font-medium text-right">Actions</th>
                    </tr>
                </thead>
                <tbody className="divide-y divide-gray-200 text-gray-600">
                    {plans.map(plan => (
                        <tr key={plan.id}>
                            <td className="px-5 py-3 font-medium text-gray-800">{plan.name}</td>
                            <td className="px-5 py-3">{plan.baseAmount}</td>
                            <td className="px-5 py-3">{plan.monthlyInstallment}</td>
                            <td className="px-5 py-3">{plan.noOfInstallments}</td>
                            <td className="px-5 py-3">
                                <PlanStatus value={plan.approvalStatus} />
                            </td>
                            <td className="px-5 py-3 text-right whitespace-nowrap">
                                <button
                                    type="button"
                                    disabled={loadingId !== null}
                                    onClick={() => onView(plan.id)}
                                    className="font-medium text-blue-600 hover:underline"
                                >
                                    View
                                </button>
                                {canEdit(plan) && (
                                    <button
                                        type="button"
                                        disabled={loadingId !== null}
                                        onClick={() => onEdit(plan)}
                                        className="ml-3 font-medium text-blue-600 hover:underline disabled:opacity-50"
                                    >
                                        {loadingId === plan.id ? 'Loading...' : 'Edit'}
                                    </button>
                                )}
                                {canDelete(plan) && (
                                    <button
                                        type="button"
                                        disabled={loadingId !== null}
                                        onClick={() => onDelete(plan)}
                                        className="ml-3 font-medium text-red-600 hover:underline disabled:opacity-50"
                                    >
                                        Delete
                                    </button>
                                )}
                                {canReview(plan, 'approve') && (
                                    <button
                                        type="button"
                                        disabled={loadingId !== null}
                                        onClick={() => onReview(plan, 'approve')}
                                        className="ml-3 font-medium text-green-700 hover:underline disabled:opacity-50"
                                    >
                                        Approve
                                    </button>
                                )}
                                {canReview(plan, 'reject') && (
                                    <button
                                        type="button"
                                        disabled={loadingId !== null}
                                        onClick={() => onReview(plan, 'reject')}
                                        className="ml-3 font-medium text-red-600 hover:underline disabled:opacity-50"
                                    >
                                        Reject
                                    </button>
                                )}
                            </td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}

export default function InstallmentPlans({ productId, productName, isActive }) {
    const user = JSON.parse(sessionStorage.getItem('user') || 'null');
    const canView = user?.permissions?.includes('installment-plan:view');
    const canCreate = user?.permissions?.includes('installment-plan:create') ?? true;
    const managerId = user?.accountType === 'tenant_manager' ? user.employeeId : null;
    const [managerBranchId, setManagerBranchId] = useState(null);
    const [branchError, setBranchError] = useState('');
    const [review, setReview] = useState(null);
    const [deleteTarget, setDeleteTarget] = useState(null);
    const [editingPlan, setEditingPlan] = useState(null);
    const [loadingId, setLoadingId] = useState(null);
    const [actionError, setActionError] = useState('');
    const [notice, setNotice] = useState('');
    const [selectedId, setSelectedId] = useState(null);
    const [showForm, setShowForm] = useState(false);
    const [revision, setRevision] = useState(0);
    const [plans, setPlans] = useState(null);
    const [error, setError] = useState(null);

    useEffect(() => {
        if (canView === false) return;

        let active = true;
        installmentPlanService.getPlansByProductId(productId)
            .then(response => {
                if (active) {
                    setPlans(response.data);
                    setError(null);
                }
            })
            .catch(error => {
                if (active) setError(error);
            });

        return () => { active = false; };
    }, [productId, canView, revision]);

    const needsBranch = Boolean(managerId && plans?.length && canView !== false
        && ['update', 'delete', 'approve', 'reject'].some(action =>
            user.permissions?.includes(`installment-plan:${action}`) !== false
        ));

    useEffect(() => {
        if (!needsBranch) return;

        let active = true;
        managerService.getManagerById(managerId)
            .then(({ data }) => {
                if (!data?.branch_id) throw new Error('Missing manager branch.');
                if (active) {
                    setManagerBranchId(data.branch_id);
                    setBranchError('');
                }
            })
            .catch(() => {
                if (active) {
                    setManagerBranchId(null);
                    setBranchError('Unable to verify your branch for plan changes.');
                }
            });

        return () => { active = false; };
    }, [managerId, needsBranch]);

    function canEdit(plan) {
        return canEditPlan(user, plan, managerBranchId);
    }

    function canDelete(plan) {
        return canDeletePlan(user, plan, managerBranchId);
    }

    function canReview(plan, action) {
        return canReviewPlan(user, plan, managerBranchId, action);
    }

    function openReview(plan, action) {
        setActionError('');
        setNotice('');
        setReview({ plan, action });
    }

    function finishReview(message = '') {
        setActionError(message);
        setReview(null);
        setPlans(null);
        setRevision(value => value + 1);
    }

    function openDelete(plan) {
        setActionError('');
        setNotice('');
        setDeleteTarget(plan);
    }

    async function deletePlan() {
        await installmentPlanService.deletePlan(deleteTarget.id);
        setNotice(`Plan "${deleteTarget.name}" deleted successfully.`);
        setDeleteTarget(null);
        setRevision(value => value + 1);
    }

    async function openEdit(plan) {
        setActionError('');
        setNotice('');
        setLoadingId(plan.id);
        try {
            const { data } = await installmentPlanService.getPlanById(plan.id);
            if (!data) throw new Error('Installment plan not found.');
            if (!canEdit(data) || data.createdBranchId !== plan.createdBranchId) {
                throw new Error('This plan is no longer eligible for editing.');
            }
            setEditingPlan(data);
        } catch (error) {
            setActionError(error.message || 'Unable to load installment plan.');
        } finally {
            setLoadingId(null);
        }
    }

    async function updatePlan(payload) {
        const { data, message } = await installmentPlanService.updatePlan(editingPlan.id, payload);
        setNotice(data?.copiedFrom
            ? message || 'The original plan was kept and a new pending plan was created.'
            : 'Plan updated and awaiting approval.');
        setEditingPlan(null);
        setRevision(value => value + 1);
    }

    async function createPlan(payload) {
        await installmentPlanService.createPlan(productId, payload);
        setShowForm(false);
        setRevision(value => value + 1);
    }

    // Sessions without a permission list rely on the endpoint's view check.
    if (canView === false || error?.status === 403) return null;

    if (!plans && !error) {
        return <p role="status" className="text-sm text-gray-500">Loading installment plans...</p>;
    }

    return (
        <section className="border-t border-gray-200 pt-5">
            <div className="flex items-center justify-between mb-4">
                <h2 className="font-semibold text-gray-800">Installment Plans</h2>
                {canCreate && (
                    <button
                        type="button"
                        disabled={!isActive || loadingId !== null}
                        title={!isActive ? 'Inactive products cannot have new plans.' : undefined}
                        onClick={() => setShowForm(true)}
                        className="px-4 py-2 text-sm bg-blue-600 text-white rounded-md hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                        Add Plan
                    </button>
                )}
            </div>
            {branchError && <p role="alert" className="mb-3 text-sm text-red-600">{branchError}</p>}
            {actionError && <p role="alert" className="mb-3 text-sm text-red-600">{actionError}</p>}
            {notice && <p role="status" className="mb-3 text-sm text-green-700">{notice}</p>}
            {review && canReview(review.plan, review.action) && (
                <PlanReviewDialog
                    plan={review.plan}
                    action={review.action}
                    onCancel={() => setReview(null)}
                    onComplete={finishReview}
                />
            )}
            {deleteTarget && canDelete(deleteTarget) && (
                <DeletePlanDialog
                    planName={deleteTarget.name}
                    onConfirm={deletePlan}
                    onCancel={() => setDeleteTarget(null)}
                />
            )}
            {editingPlan && (
                <InstallmentPlanForm
                    title="Edit Installment Plan"
                    submitLabel="Save Changes"
                    notice="Changes require reapproval. If a sale uses this plan, saving will create a new pending plan and leave the original unchanged."
                    initialValues={editingPlan}
                    onSubmit={updatePlan}
                    onCancel={() => setEditingPlan(null)}
                />
            )}
            {selectedId !== null && (
                <InstallmentPlanDetails
                    key={selectedId}
                    planId={selectedId}
                    productName={productName}
                    onClose={() => setSelectedId(null)}
                />
            )}
            {showForm && canCreate && isActive && (
                <InstallmentPlanForm
                    onSubmit={createPlan}
                    onCancel={() => setShowForm(false)}
                />
            )}
            {error ? (
                <p role="alert" className="text-sm text-red-600">{error.message}</p>
            ) : plans.length ? (
                <PlanTable
                    plans={plans}
                    onView={setSelectedId}
                    canEdit={canEdit}
                    onEdit={openEdit}
                    canDelete={canDelete}
                    onDelete={openDelete}
                    canReview={canReview}
                    onReview={openReview}
                    loadingId={loadingId}
                />
            ) : (
                <p className="text-sm text-gray-500">No installment plans available.</p>
            )}
        </section>
    );
}
