# Employee Transfers — reconstructed use cases

[Design map](../README.md#design-map) · [Actors](../diagrams/use-case/employee-transfers.drawio) · [System sequences](../diagrams/system-sequence/employee-transfers.drawio) · [Activities](../diagrams/activity/employee-transfers.drawio) · [States](../diagrams/state-machine/employee-transfers.drawio)

Only the tenant owner arranges or cancels moves. A manager’s [first placement](manager-management.md#be-om3-04) is immediate. A subsequent move requires two different active locations in the same organization. A login role must stay the same and have a linked account. Non-login roles may change between compatible designations.

Midnight means the start of the next calendar date in the incoming date’s organization time zone, including holidays and weekends. The fallback is Asia/Karachi. Later policy changes do not reschedule an existing request. Processing can finish later than the recorded effective time. The time event is a trigger, not a person or an external operator.

Salary is checked when a different destination designation is requested and always at execution. Execution also rechecks the requesting owner’s authority, unchanged source assignment and manager capacity. A suspended or deleted organization is skipped. A failed or cancelled request is final. A replacement requires a new request.

The [common conditions](../README.md#business-boundary) apply throughout. Sequence and activity tabs use the scenario ID.

<a id="be-om5-01"></a>

## BE-OM5-01 · Schedule a branch transfer

**Actor** Tenant owner

**Precondition** An active employee has a current branch and resolved designation.

**Main flow**

1. **Tenant owner** — Choose another branch, give a reason and specify a replacement designation if needed.
2. **OmniLend** — Check both branches, role compatibility, linked account and capacity, then set the effective time.
3. **OmniLend** — Show the stored effective instant and pending status to the owner.

**Alternative** Keep the current designation when it also applies at the destination.

**Exception** A duplicate pending request, incompatible role or unavailable destination prevents scheduling.

**Postcondition** One pending transfer is recorded and the current assignment remains in force.

**Business rule** The move is due next calendar day at tenant-local midnight, including holidays. No destination slot is reserved.

<a id="be-om5-02"></a>

## BE-OM5-02 · Review transfer outcomes

**Actor** Tenant owner

**Precondition** The owner may review the employee’s transfers.

**Main flow**

1. **Tenant owner** — Request the employee’s transfer history.
2. **OmniLend** — Show source, destination, scheduled time and outcome in newest request order.
3. **Tenant owner** — Use the outcome to decide whether cancellation or a new request is appropriate.

**Alternative** For a failure, inspect its reason before arranging a replacement request.

**Exception** An unknown or out-of-scope employee has no accessible transfer history.

**Postcondition** The owner can distinguish pending, completed, failed and cancelled requests.

**Business rule** A pending request alone does not demonstrate a completed move.

<a id="be-om5-03"></a>

## BE-OM5-03 · Cancel a pending move

**Actor** Tenant owner

**Precondition** The owner has identified a pending transfer.

**Main flow**

1. **Tenant owner** — Select the employee and request cancellation of that move.
2. **OmniLend** — Confirm that the request still belongs to the employee and remains pending.
3. **OmniLend** — Keep the current assignment and record the cancellation time.

**Alternative** Cancellation can still succeed after the effective instant if the request remains pending.

**Exception** A request already completed, failed or cancelled is no longer available for cancellation.

**Postcondition** The cancellation and its actor are recorded without moving the employee.

**Business rule** Termination also cancels a pending move. Deactivation alone leaves it pending.

<a id="be-om5-04"></a>

## BE-OM5-04 · Apply a scheduled move

**Actor** Tenant owner as stakeholder. The stored effective instant triggers the scenario

**Precondition** A pending request has reached its stored effective instant.

**Main flow**

1. **Time event** — The effective instant arrives while the request is still pending.
2. **OmniLend** — Recheck tenant, requester authority, source, employee, destination, salary, account and capacity.
3. **OmniLend** — Record completion and make the outcome available for owner review.

**Alternative** An ineligible tenant leaves the request pending. An interrupted attempt can be retried.

**Exception** An invalid assignment or lost authority records a failed move without changing the branch.

**Postcondition** The employee moves and assignment history uses the scheduled instant. Previous sessions become invalid.

**Business rule** A due pending move blocks sign-in and session use. No employee cash settlement check runs. An eligible owner can review the outcome.
