# Manager capacity — reconstructed use cases

[Design map](../README.md#design-map) · [Actors](../diagrams/use-case/manager-limits.drawio) · [System sequences](../diagrams/system-sequence/manager-limits.drawio) · [Activities](../diagrams/activity/manager-limits.drawio) · [States](../diagrams/state-machine/manager-limits.drawio)

## Business rules

[Common conditions](../README.md#business-boundary) and [time rules](../README.md#shared-time-rules) apply to every scenario.

A branch ceiling overrides the tenant ceiling. The tenant ceiling applies independently to each inheriting branch. The system fallback is unlimited. Count active assigned managers. [First placement](../../organization-management/use-cases/manager-management.md) and [transfer execution](../../organization-management/use-cases/employee-transfers.md) check capacity. Scheduling reserves no place.

A ceiling must be at least one. Count an existing manager only once when checking a placement. If a branch has three active managers, removing its ceiling of four would fail when the inherited ceiling is two.

## Operation traceability

[Technical reference](https://github.com/1-ahsan/OmniLend/blob/development-v2/docs/organization-policies/api/manager-limits.md) · Base `/api/organization-policies/manager-limits`

| Operation relative to base | Scenario |
| --- | --- |
| `GET /` | [BE-OP3-01](#be-op3-01) |
| `GET /applicable/:scope` | [BE-OP3-01](#be-op3-01) |
| `GET /effective` | [BE-OP3-01](#be-op3-01) |
| `POST /` | [BE-OP3-02](#be-op3-02) |
| `PUT /:id` | [BE-OP3-02](#be-op3-02) |
| `PATCH /:id/reset` | [BE-OP3-03](#be-op3-03) |
| `DELETE /:id/override` | [BE-OP3-03](#be-op3-03) |

<a id="be-op3-01"></a>

## BE-OP3-01 · Review staffing capacity

**Actor** Tenant owner or Assigned manager

**Precondition** A placement or staffing review is planned.

**Main flow**

1. **Initiator** — Request the limit for an active branch.
2. **OmniLend** — Apply branch, tenant and unlimited precedence.
3. **OmniLend** — Show the applicable ceiling or unlimited result.

**Alternatives** Browse stored limits. Owners can inspect history, a chosen instant or the tenant default. Assigned managers see their branch only.

**Exceptions** An unavailable branch or out-of-scope request cannot supply a placement decision.

**Postcondition** The ceiling is known without reserving a place.

<a id="be-op3-02"></a>

## BE-OP3-02 · Set a manager ceiling

**Actor** Tenant owner

**Precondition** An active branch or tenant scope is selected.

**Main flow**

1. **Initiator** — Submit a positive whole-number ceiling.
2. **OmniLend** — Compare staffing at each affected branch.
3. **OmniLend** — Confirm the immediate limit.

**Alternatives** Replace an existing open ceiling. A tenant change skips branches with their own limit.

**Exceptions** A ceiling below active staffing, a scheduled start or a conflicting version is refused.

**Postcondition** Affected branches use the new ceiling immediately.

<a id="be-op3-03"></a>

## BE-OP3-03 · Remove a capacity exception

**Actor** Tenant owner

**Precondition** An effective limit exists.

**Main flow**

1. **Initiator** — Choose the limit to reset.
2. **OmniLend** — Check staffing against the exposed fallback.
3. **OmniLend** — Confirm removal and inherited capacity.

**Alternatives** Use branch-only removal to preserve future limits. It can return no policy when unlimited. Standard reset also supports the tenant default.

**Exceptions** Branch-only removal rejects tenant defaults. A restrictive fallback blocks removal.

**Postcondition** Assignments remain intact and subsequent placements use inherited capacity.
