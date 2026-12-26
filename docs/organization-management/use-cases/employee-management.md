# Employee Management — reconstructed use cases

[Design map](../README.md#design-map) · [Actors](../diagrams/use-case/employee-management.drawio) · [System sequences](../diagrams/system-sequence/employee-management.drawio) · [Activities](../diagrams/activity/employee-management.drawio) · [States](../diagrams/state-machine/employee-management.drawio)

A **staff administrator** is the tenant owner or an authorized manager working in their own active branch. Managers can target only non-manager employees there. Only the owner can administer managers, assign manager roles, resolve unknown designations or rehire. The owner cannot target owner records here. Changes affecting a login require the corresponding account authority.

Choose an active organization-wide or matching branch designation. A branch manager and data operator have login roles. Sales and recovery agents and other ordinary employees do not. The designation determines the role. Only a manager may remain unassigned. A login role change requires explicit confirmation and an email for the destination login. The [manager scenarios](manager-management.md) describe manager-specific profile and assignment decisions.

See [operator provisioning](../../system-foundations/use-cases/account-lifecycle.md#be-sf2-03), [reset](../../system-foundations/use-cases/account-lifecycle.md#be-sf2-04), [disable access](../../system-foundations/use-cases/account-lifecycle.md#be-sf2-05) and [restore access](../../system-foundations/use-cases/account-lifecycle.md#be-sf2-06). An expired temporary password can be reset for an eligible active account. Reset cannot unlock a locked login.

The [common conditions](../README.md#business-boundary) apply throughout. Sequence and activity tabs use the scenario ID.

<a id="be-om4-01"></a>

## BE-OM4-01 · Find and inspect an employee

**Actor** Staff administrator

**Precondition** The administrator may view staff in the relevant scope.

**Main flow**

1. **Staff administrator** — Search staff and select an employee.
2. **OmniLend** — Apply the permitted scope and filters, then show profile, pay policy and access indicators.
3. **Staff administrator** — Review the selected employee’s current assignment and salary eligibility.

**Alternative** Filter by branch, designation, employment, unresolved assignment or salary exception.

**Exception** An out-of-scope employee is unavailable.

**Postcondition** The administrator can distinguish employment, account status and login eligibility.

**Business rule** An owner can see manager employees. A branch manager cannot see manager targets. Owner records are excluded.

<a id="be-om4-02"></a>

## BE-OM4-02 · Register an employee

**Actor** Staff administrator

**Precondition** A suitable active designation and eligible branch are available.

**Main flow**

1. **Staff administrator** — Provide name, designation, branch, salary and relevant profile details.
2. **OmniLend** — Determine the role, check salary and assignment, and establish employment and initial history.
3. **OmniLend** — Record starting pay, designation, employment and any branch assignment.

**Alternative** For an operator, provide login email and receive a temporary credential. Ordinary staff have no login.

**Exception** Ineligible placement, duplicate identity or failed account creation prevents registration.

**Postcondition** The employee is active with a recorded starting salary and designation.

**Business rule** A branch manager defaults to their own branch. Only owners may register managers. Employee registration starts bonus at zero.

<a id="be-om4-03"></a>

## BE-OM4-03 · Correct an employee profile

**Actor** Staff administrator

**Precondition** The employee is visible and the administrator can edit the profile.

**Main flow**

1. **Staff administrator** — Submit corrections to name, contact details, national identity or joining date.
2. **OmniLend** — Check the changed values and preserve all other profile details.
3. **Staff administrator** — Review the saved fields under the same employee identity.

**Alternative** An employee without a login role may have their email corrected.

**Exception** Login email edits, duplicate identity or an empty submission fail.

**Postcondition** The profile is updated without changing role, branch or pay.

**Business rule** A profile correction cannot clear details with blank values or change employment.

<a id="be-om4-04"></a>

## BE-OM4-04 · Adjust salary

**Actor** Staff administrator

**Precondition** The employee has a resolved eligible assignment and is not terminated.

**Main flow**

1. **Staff administrator** — Submit a different salary and a reason.
2. **OmniLend** — Compare the amount with the applicable range and record the previous and new pay.
3. **Staff administrator** — Review the recorded change against the previous salary.

**Alternative** Correct pay for eligible inactive staff before reactivation.

**Exception** An unchanged, negative, over-precise or out-of-range salary is rejected.

**Postcondition** The new salary and its policy decision appear in salary history.

**Business rule** The designation range takes precedence over the tenant range. Without either, the minimum is zero and there is no upper limit. Bonus remains separate.

<a id="be-om4-05"></a>

## BE-OM4-05 · Change an employee designation

**Actor** Staff administrator

**Precondition** The employee is active with a resolved designation.

**Main flow**

1. **Staff administrator** — Choose a different eligible designation and confirm any login role change.
2. **OmniLend** — Check role, pay and capacity, then adjust employment classification and any affected login.
3. **OmniLend** — Retire an outgoing login or issue credentials for a new login role where applicable.

**Alternative** Supply a corrected salary and reason when the new designation requires different pay.

**Exception** Missing confirmation, required email or authority prevents a login role change.

**Postcondition** The new designation and any associated pay change are recorded.

**Business rule** The branch stays fixed. An active move into a login role can issue credentials. A move out retires access.

<a id="be-om4-06"></a>

## BE-OM4-06 · Resolve an unknown designation

**Actor** Tenant owner

**Precondition** The owner has identified an employee without a recorded designation.

**Main flow**

1. **Tenant owner** — Select the appropriate designation and confirm any login role change.
2. **OmniLend** — Check compatibility and classify the employee at their existing salary.
3. **Tenant owner** — Review any pay exception and arrange an eligible salary correction separately.

**Alternative** For an inactive or terminated employee, defer new login provisioning.

**Exception** An already resolved employee or incompatible designation is rejected.

**Postcondition** The designation is recorded and any salary violation is reported.

**Business rule** Resolution preserves salary even when outside the current range. Use a separate pay correction when eligible.

<a id="be-om4-07"></a>

## BE-OM4-07 · Deactivate employment

**Actor** Staff administrator

**Precondition** The employee is active.

**Main flow**

1. **Staff administrator** — Request deactivation and optionally give a reason.
2. **OmniLend** — Record inactive employment and disable active login access.
3. **OmniLend** — Record the departure from active employment without ending the engagement.

**Alternative** A scheduled transfer remains pending and can fail if the employee stays inactive.

**Exception** An invalid transition or a failed account change prevents deactivation.

**Postcondition** The employee retains their assignment and loses ordinary access.

**Business rule** Manager capacity is released. Deactivation does not terminate employment or cancel pending transfers.

<a id="be-om4-08"></a>

## BE-OM4-08 · Reactivate employment

**Actor** Staff administrator

**Precondition** The employee is inactive.

**Main flow**

1. **Staff administrator** — Request reactivation with an optional explanation.
2. **OmniLend** — Recheck current placement, designation, salary and manager capacity and restore eligible access.
3. **Staff administrator** — Confirm the restored placement and deliver any newly issued credential.

**Alternative** An absent login for a login role can be provisioned with an email and creation authority.

**Exception** A locked account, unavailable branch or policy conflict prevents restoration.

**Postcondition** Employment is active and an eligible linked login is restored.

**Business rule** Restoring an existing account does not renew expired credentials. Terminated employees require rehire.

<a id="be-om4-09"></a>

## BE-OM4-09 · Terminate employment

**Actor** Staff administrator

**Precondition** The employee is active or inactive.

**Main flow**

1. **Staff administrator** — Give the reason for ending employment.
2. **OmniLend** — Cancel any pending transfer, record termination and withdraw login access.
3. **OmniLend** — Retain prior assignments and the termination decision for later review.

**Alternative** An already inactive employee can be terminated directly.

**Exception** An absent reason, repeated termination or failed dependent change prevents completion.

**Postcondition** Employment ends and the reason and prior history remain available.

**Business rule** The branch assignment remains recorded. Employees are retained and cannot be deleted.

<a id="be-om4-10"></a>

## BE-OM4-10 · Rehire a former employee

**Actor** Tenant owner

**Precondition** The owner has identified a terminated employee.

**Main flow**

1. **Tenant owner** — Specify branch, designation and salary and confirm any login role change.
2. **OmniLend** — Validate the proposed engagement and record a new active period under the same identity.
3. **OmniLend** — Keep previous termination events and record the return to employment.

**Alternative** Issue fresh credentials for a returning login role. Record a new assignment period if the branch changes.

**Exception** A salary change without a reason, an invalid placement or failed provisioning blocks rehire.

**Postcondition** The returning employee is active with retained employment history.

**Business rule** A branch is required even for a returning manager. Current termination details are cleared while the historical event remains.

<a id="be-om4-11"></a>

## BE-OM4-11 · Review employment history

**Actor** Staff administrator

**Precondition** The employee is currently visible and history access is granted.

**Main flow**

1. **Staff administrator** — Select employment, salary, designation or branch history.
2. **OmniLend** — Limit the selected history to the actor’s scope and order it newest first.
3. **Staff administrator** — Compare the sequence of decisions with the relevant assignment periods.

**Alternative** Inspect a migration baseline that has no prior value or named decision maker.

**Exception** Restricted or unavailable history cannot be treated as evidence of no prior changes.

**Postcondition** The administrator sees the recorded changes or assignment periods.

**Business rule** Managers see branch-specific events. Employment events are attributed using assignment periods. Owners alone review scheduled moves.
