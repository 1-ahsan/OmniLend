# Manager capacity policies

[Policy index](../../../../../docs/organization-policies/README.md) · [Route reference](../../../../../docs/organization-policies/api/manager-limits.md)

Base path `/api/organization-policies/manager-limits`. Use a Bearer access token. The authenticated session supplies the tenant and actor. Reads require `manager-limit:view` and an owner or assigned branch manager. Writes require an owner with `manager-limit:manage`. Managers can read only their own active branch and cannot request history or an explicit evaluation time.

## Effective capacity

GET /effective accepts optional branchId (UUID) and at (owner only, YYYY-MM-DD at tenant midnight or ISO timestamp with offset). Omit at for current time. Without branchId an owner sees the tenant default and an assigned manager sees their own effective branch policy. Branch-specific lookups require a currently accessible, active branch even for historical queries.

Example GET /effective?branchId=91f4f183-7a84-4dc1-beb5-2072e6ba0328

```json
{
  "success": true,
  "data": {
    "source": "system",
    "configured": false,
    "effectiveAt": "2026-12-20T10:00:00.000Z",
    "policy": {
      "id": null,
      "max_active_managers": null,
      "source": "system",
      "configured": false
    }
  }
}
```

An effective branch override wins over the tenant-wide limit, then the system default applies. Intervals include the start and exclude the end. Configured results use source branch or tenant, configured true and a stored policy with UUID, tenant_id, nullable branch_id, max_active_managers, effective_from, effective_to and creator/version metadata. A tenant limit applies separately to each inheriting branch.

A null maximum means no additional organizational limit. Never convert it to zero. Count active assigned managers only. Creation, assignment, reactivation, rehire and transfers check capacity, including a fresh check at transfer execution. Branch subscription limits, salary, designation, employment, branch access and account restrictions still apply. A lower limit never changes staffing automatically.

## Configuration and compatibility

| Route | Contract |
| --- | --- |
| GET / | data contains items, page and limit. Optional branchId, default=true for tenant versions, history=true for owner history, page and limit. No synthetic rows. |
| GET /applicable/:scope | Supply the branch UUID. data contains the effective policy directly, including source and configured. Previously absent limits now return the system object. |
| POST / | JSON `{"maxActiveManagers":3}` for tenant default. Add branchId for a branch. HTTP 201 with stored row in data. |
| PUT /:id | JSON `{"maxActiveManagers":4}` replaces an open version in its existing scope. HTTP 200 with successor in data. |
| DELETE /:id/override | Legacy branch removal. Preserves future versions and returns the inherited row or null. Prefer PATCH reset for retries. |

Configuration accepts positive integer maxima through 2147483647. Writes remain immediate. POST and PUT do not accept effectiveFrom. Existing scheduled rows are respected. POST after a reset fills the gap until the next preserved start. Use configured version IDs for edits, never the null system ID.

## Reset

PATCH /:id/reset affects the current tenant or branch version immediately. Optional JSON body

```json
{"scheduled":"preserve","reason":"Resume the tenant limit"}
```

Omitting scheduled preserves future versions. Explicit cancel affects only future versions of that exact scope. The optional reason must be nonblank and at most 500 characters. No backdating. Cancelled versions remain in history with cancelled_at and original_effective_to, and an empty effective interval. The reset version retains reset_mode and its prior end. A null original end means the version was open-ended.

HTTP 200 returns the effective response above with data.changed and data.cancelledPolicyIds. A same-mode retry returns current resolution, false and an empty array without duplicating events. A different mode on the same reset conflicts. Branch reset restores tenant or system capacity. Tenant reset restores system capacity only where no branch override applies. Refresh effective and configured data after a write.

If inheritance would put a branch above capacity, the transaction rolls back, including any cancellations. Example HTTP 409

```json
{"message":"Branch 91f4f183-7a84-4dc1-beb5-2072e6ba0328 has 3 active managers. Limit: 2."}
```

Adjust staffing or the inherited limit explicitly before retrying. Other errors include 400 for malformed input, 401 for invalid authentication, 403 for denied scope or permissions, 404 for unavailable resources, 409 for overlap, unsafe boundaries or inactive versions, and 500 for unexpected failures.

Changes use tenant-first locking and transactional important audit records and notifications. Deploy migration 029 after 028 before enabling resets. Downgrade is guarded where it would discard reset or cancellation history.
