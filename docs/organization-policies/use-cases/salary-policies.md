# Salary ranges — reconstructed use cases

[Design map](../README.md#design-map) · [Actors](../diagrams/use-case/salary-policies.drawio) · [System sequences](../diagrams/system-sequence/salary-policies.drawio) · [Activities](../diagrams/activity/salary-policies.drawio) · [States](../diagrams/state-machine/salary-policies.drawio)

## Business rules

[Common conditions](../README.md#business-boundary) and [time rules](../README.md#shared-time-rules) apply to every scenario.

A designation range takes precedence over the tenant range. Otherwise the system permits zero and above without a ceiling. Both bounds are inclusive. [Employee decisions](../../organization-management/use-cases/employee-management.md) use applicable pay rules. An unchanged manager salary can bypass revalidation during profile editing. Publication never rewrites existing pay.

Bounds are nonnegative monetary amounts with at most two decimal places. A new interval in a gap stops at the next scheduled range. A successor retains its scope. A later check can reject an out-of-range salary even though the earlier publication left the employee record intact.

## Operation traceability

[Technical reference](https://github.com/1-ahsan/OmniLend/blob/development-v2/docs/organization-policies/api/salary-policies.md) · Base `/api/organization-policies/salary-policies`

| Operation relative to base | Scenario |
| --- | --- |
| `GET /` | [BE-OP2-01](#be-op2-01) |
| `GET /:id` | [BE-OP2-01](#be-op2-01) |
| `GET /applicable/:scope` | [BE-OP2-01](#be-op2-01) |
| `GET /effective` | [BE-OP2-01](#be-op2-01) |
| `POST /` | [BE-OP2-02](#be-op2-02) |
| `PUT /:id` | [BE-OP2-02](#be-op2-02) |
| `PATCH /:id/reset` | [BE-OP2-03](#be-op2-03) |

<a id="be-op2-01"></a>

## BE-OP2-01 · Determine permissible pay

**Actor** Tenant owner or Manager

**Precondition** The reader knows the intended scope.

**Main flow**

1. **Initiator** — Request the applicable range for a title.
2. **OmniLend** — Resolve designation, tenant and system terms in order.
3. **OmniLend** — Show minimum, maximum and policy source.

**Alternatives** Browse stored ranges or open one version. An owner can inspect history or evaluate a chosen instant. Omit the title to resolve the tenant default.

**Exceptions** An invisible title or a restricted history request prevents disclosure.

**Postcondition** The reader can assess a proposed salary without changing it.

<a id="be-op2-02"></a>

## BE-OP2-02 · Publish salary bounds

**Actor** Tenant owner

**Precondition** The scope is tenant-wide or an active designation.

**Main flow**

1. **Initiator** — Propose minimum, maximum and start.
2. **OmniLend** — Check bounds, eligibility and period conflicts.
3. **OmniLend** — Confirm the stored range and start.

**Alternatives** Replace an open version with a later successor. Omit the start for immediate effect. Historical starts are possible in free intervals.

**Exceptions** Negative or reversed bounds, inactive titles and overlapping periods prevent publication.

**Postcondition** The range applies during its interval. Existing pay stays unchanged.

<a id="be-op2-03"></a>

## BE-OP2-03 · Restore inherited pay rules

**Actor** Tenant owner

**Precondition** A range is in force in the chosen scope.

**Main flow**

1. **Initiator** — Choose the range and treatment of future versions.
2. **OmniLend** — End current coverage and resolve the fallback.
3. **OmniLend** — Show inherited terms and affected schedules.

**Alternatives** Keep future terms by default or cancel them. Repeating the same reset mode reports no change.

**Exceptions** Changing the mode on a completed reset is refused.

**Postcondition** Inheritance begins immediately until another range applies.
