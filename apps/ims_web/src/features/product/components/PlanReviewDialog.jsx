import DecisionDialog from '../../../shared/components/DecisionDialog.jsx';
import installmentPlanService from '../services/installmentPlanService.js';

export default function PlanReviewDialog({ plan, action, onCancel, onComplete }) {
    return (
        <DecisionDialog subject="Installment Plan" description={`“${plan.name}”`}
            action={action} onCancel={onCancel} onComplete={message => onComplete(message)}
            decide={rejectionReason => action === 'reject'
                ? installmentPlanService.rejectPlan(plan.id, { rejectionReason })
                : installmentPlanService.approvePlan(plan.id)} />
    );
}
