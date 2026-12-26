# Salary policies

[Policy index](../../../../../docs/organization-policies/README.md) · [Route reference](../../../../../docs/organization-policies/api/salary-policies.md)

Base path `/api/organization-policies/salary-policies`. Authenticate with a Bearer token. Tenant and actor come from the session. Reads require `salary-policy:view`. Owners and permitted managers can read within their designation scope. Only owners with `salary-policy:manage` can write. Owners alone may request history or explicit evaluation times.

## Effective salary range

`GET /effective?designationId=<uuid>&at=2026-12-20`

Both parameters are optional. Omit designationId to resolve the tenant default. Omit at for the database clock. A calendar date means midnight in the tenant timezone effective on that date. An ISO timestamp requires Z or a numeric offset. Effective intervals include the start and exclude the end.

Example HTTP 200 with no applicable configuration

```json
{
  "success": true,
  "data": {
    "source": "system",
    "configured": false,
    "effectiveAt": "2026-12-19T19:00:00.000Z",
    "policy": {
      "id": null,
      "source": "system",
      "configured": false,
      "min_salary": "0.00",
      "max_salary": null
    }
  }
}
```

An applicable designation version wins over the tenant version for both system and custom designations. Otherwise use the immutable system default. Configured results have source designation or tenant, configured true, and the persisted version fields including its UUID. A tenant result may be inherited. Branch is reserved for other policies. A missing or inaccessible scope is an error.

For compatibility `GET /applicable/:scope` takes a designation UUID and accepts the same optional owner at parameter and returns the resolved policy directly in data. The previously null result is now a system object. Never send its null ID to write routes. A null maximum removes the organizational ceiling. Monetary values still require 0 through 9999999999.99 with at most two decimal places.

## Configured versions

- `GET /` returns data with items, page and limit. Optional query fields are page, limit, designationId, default=true for tenant versions and history=true for all versions including scheduled, ended and cancelled records. System defaults never appear here.
- `GET /:id` returns a stored version. Managers only see currently applicable, visible records.
- `POST /` creates a version (201). Example body is `{"minSalary":"10.00","maxSalary":"500.00"}`. Add designationId for an override. Omit it or send null for a tenant version. Optional effectiveFrom follows the date rules above and defaults to now.
- `PUT /:id` publishes a successor (200) with the same body excluding designationId. Supply both bounds. Only an open-ended version can be closed this way. The successor must start later. Writes return the stored version in data.

## Reset

`PATCH /:id/reset` targets a currently effective configured version. Reset is immediate at database time. No client-supplied effective date is accepted.

```json
{"scheduled":"preserve","reason":"Return to inherited pay range"}
```

Both fields are optional. A supplied reason must be nonblank and at most 500 characters. Omission of scheduled means preserve. Use cancel only after explicit confirmation. It cancels all later versions in the exact same tenant and designation scope, leaving other scopes untouched. A tenant reset leaves designation overrides intact.

HTTP 200 uses the effective response above with two additional fields in data. changed is true on the first reset. cancelledPolicyIds lists UUIDs cancelled by this request. Repeating the same mode returns changed false, an empty list and the effective policy as of the retry. It does not change subsequent configurations or duplicate events. Retrying with another mode conflicts.

The ended version retains reset_mode and original_effective_to. Cancelled rows retain cancelled_at, their planned effective_from and original_effective_to (null means open-ended). Their effective_to equals effective_from so they never apply. Use POST to configure the resulting gap. Its end is bounded by the next preserved start. Existing salary amounts and prior salary decisions never change. Reset, audit and important notifications share one transaction.

## Frontend and errors

Use effective results for validation and configured versions for editing. Allow employee and manager workflows without configuration. Display unlimited for null maximum. Refresh effective and configured data after changes. Salary history includes policy_source (system, tenant or designation). System decisions have null salary_policy_id. Legacy baseline entries without a linked policy have null source. Absence alone no longer yields missing_policy. Unresolved designations and actual range violations still matter.

Errors contain message. Expect 400 for malformed input, 401 for unauthenticated requests, 403 for denied permissions, 404 for unknown or invisible scopes or versions, 409 for overlap, invalid boundaries, conflicting retries or resetting a future or previously superseded version, and 422 for compensation outside a configured range.

## Deployment

Coordinate migration 028 with the API and transfer worker upgrade before accepting salary writes. No policy seed is needed. The down migration refuses to discard system decisions or reset history. Use a forward correction if such data exists.
