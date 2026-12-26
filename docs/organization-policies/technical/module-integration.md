# Transactions and consumers

[Module wiring](../../../services/api/src/modules/organization-policies/index.js) · [Shared transactions](../../shared-services/technical/transactions.md) · [Audit logging](../../shared-services/technical/audit-logging.md)

## Request boundaries

The operation wrappers run reads and mutations through the unit of work. Mutations pass one transaction client through checks, writes, audit and notification persistence. Failure rolls back the transaction. Read results are snapshots for display. A preview reserves neither capacity nor an interval.

- [Designation change sequence](../diagrams/sequence/designation.drawio) — [DesignationOperation](../../../services/api/src/modules/organization-policies/application/usecases/designation/DesignationOperation.js) uses the actor's shared tenant lock. Existing rows are locked for update before editability and no-op checks. A manager change requires eligible owner recipients. Missing recipients cause 409 and rollback.
- [Policy publication sequence](../diagrams/sequence/publication.drawio) — [PolicyOperation](../../../services/api/src/modules/organization-policies/application/usecases/policy/PolicyOperation.js), [CalendarOperation](../../../services/api/src/modules/organization-policies/application/usecases/calendar/CalendarOperation.js) and [ParticipationOperation](../../../services/api/src/modules/organization-policies/application/usecases/participation/ParticipationOperation.js) acquire the eligible tenant for update before write-side actor checks. Bonus extends PolicyOperation. This serializes cooperating tenant writers. Database exclusions protect version boundaries. Calendar conflicts and overlaps map to 409. Invalid calendar settings can map to 400.
- [Attendance reset sequence](../diagrams/sequence/attendance-reset.drawio) — [reset](../../../services/api/src/modules/organization-policies/application/usecases/calendar/ResetAttendancePolicy.js) resolves the incoming policy at the end date inside the transaction. A timezone conflict rolls back the provisional close. See [reset options](business-rules.md#reset-options).

## Audit and notifications

Combine each prefix and suffix with a dot. The audit identifies the actor, tenant, entity, applicable branch and prior/new values. Important metadata is set on the policy and holiday families. Designation writes omit that flag.

| Prefix | Suffixes | Recipient and payload distinctions |
| --- | --- | --- |
| designation | create, update, deactivate, reactivate | `employee_designation`. Manager changes notify owners. Identical state/name skips the event. |
| salary-policy, manager-limit | created, updated, reset | Owners and eligible managers, respecting branch scope and capacity overrides. Reset records the effective fallback and cancellation details. |
| manager-limit | removed | Legacy branch removal records a null new row even if an inherited policy is returned. |
| attendance-policy | created, updated, reset | Eligible viewers and owners. Reset records the closed row and incoming source and ID. |
| holiday | created, cancelled | Eligible calendar recipients. Cancellation retains the prior record. |
| bonus-policy | created, updated, discontinued, reset | Managers affected by old or new designation coverage. Reset also targets owners and records each changed version. |
| participation-limit | created, updated, reset | Eligible owner recipients. An all-null replacement is a reset. |

## Workforce

[Employee Management](../../organization-management/api/employees.md) and [Manager Management](../../organization-management/api/managers.md) use the [policy service](../../../services/api/src/modules/organization-policies/application/services/OrganizationPolicyService.js). Resolve active designations in tenant/branch scope and keep login eligibility distinct from custom job titles. Salary checks use the applicable decision for the employee operation. Capacity validation locks the tenant and skips unassigned managers. Assignment and [transfer execution](../../organization-management/technical/employee-transfers.md) must consider current destination eligibility. A scheduled transfer does not reserve a manager slot. Calendar helpers supply local date and midnight.

## Sale draft participation

[Sequence](../diagrams/sequence/participation.drawio) · [Sale Draft contract](../../../services/api/src/modules/sales/sale-draft/README.md) · [Draft adapter](../../../services/api/src/modules/sales/sale-draft/application/DraftParticipation.js) · [Capacity rules](../../../services/api/src/modules/sales/sale-draft/domain/ParticipationCapacity.js)

The caller holds the tenant lock and supplies unique resolved participants and a verified source draft in its transaction. [Effective limits](../../../services/api/src/modules/organization-policies/application/services/ParticipationLimitService.js) apply across branches. All-null limits skip counting. Otherwise count active saved drafts including inactive branches, excluding the source. Position zero is the customer. Other positions are guarantors. Retained identities in the same role are grandfathered. A role switch checks the destination role. A new identity must fit both role and combined ceilings.

A failed check gives 409 `PARTICIPATION_LIMIT_EXCEEDED` with `position` and `category`. The strict approval helper rechecks all participants. Its existence alone does not establish an exposed approval workflow.
