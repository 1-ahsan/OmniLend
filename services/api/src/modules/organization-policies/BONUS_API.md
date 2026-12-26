# Bonus policies

[Policy index](../../../../../docs/organization-policies/README.md) · [Route reference](../../../../../docs/organization-policies/api/bonus-policies.md)

Base path `/api/organization-policies/bonus-policies`. Authenticate with a bearer token.
Successful responses use `{ "success": true, "data": ... }`. Dates are tenant-local YYYY-MM-DD,
inclusive start and exclusive end. A null end is open.

## Reads — bonus-policy:view

Owners can select dates and inspect history. Managers see current versions for global and
assigned-branch designations only. Returned designation IDs respect that scope.

- GET /effective?designationId=UUID&at=YYYY-MM-DD requires a designation. Omit owner-only
  `at` for today. Data is `{"source":"system","configured":false,"policies":[]}` when
  nothing applies. This creates no entitlement, commission or bonus and blocks no business.
  Otherwise data is `{"source":"designation","configured":true,"policies":[...]}`.
  Each matching version appears independently. Never assume one result or sum the list.
- GET /applicable/:designationId accepts the same optional date and returns the existing array.
- GET / returns `{items,page,limit}`. Filters include page, limit, designationId, bonusType,
  policyKey and active. Owners can use at, active=false or history=true (history excludes at
  and active filters). Use history=true&policyKey=UUID for a family's versions.
- GET /:id returns a version. Fields include id, tenant_id, policy_key, name, description,
  bonus_type, calculation_type, fixed_amount, percentage, minimum_qualifying_amount,
  designation_ids, effective_from, effective_to, created_by, created_at, discontinued_by
  and discontinued_at. Use dates for applicability even when discontinued_at is present.

## Writes — owner with bonus-policy:manage

POST / creates a family (201). PUT /:id publishes a later version (200) starting after
today and the previous start. A successor normally inherits an omitted end date. At the exact previous end the close step is skipped and the successor can be open-ended. Both return a version and accept a full configuration:

```json
{"name":"Sale reward","bonusType":"SALES","calculationType":"FIXED_AMOUNT",
 "fixedAmount":"18.35","minimumQualifyingAmount":"100.00",
 "designationIds":["<uuid>"],"effectiveFrom":"2027-01-01"}
```

Optional description, minimumQualifyingAmount and effectiveTo. Use active designations
and active associated branches. Categories are SALES, RECOVERY, TARGET_ACHIEVEMENT and
OTHER. Supply either a positive fixedAmount or PERCENTAGE with percentage in (0,100]
(up to four decimal places). Below the qualifying minimum the existing helper returns zero.
Percentage results round half up to cents. No automatic calculation runs here.

- PATCH /:id/discontinue retains the latest-version operation. Optional effectiveTo
  defaults to tomorrow or a scheduled version's start. Returns the discontinued version.
- PATCH /:id/reset accepts `{"scheduled":"preserve","reason":"Review"}`. Both fields
  are optional. Reason must be nonblank and at most 500 characters. Select today's
  version to end the family from tomorrow. Preserve keeps future versions, including
  successors starting tomorrow. Explicit cancel also closes every scheduled version
  of the same policy_key at its own start (empty interval). Selecting a scheduled version
  requires cancel and targets the whole family, including its current version.
  Expired selections and unchanged retries do nothing. Each changed version generates
  a transactional audit and important notifications to owners and eligible managers.
  Data is `{"policyKey":"<uuid>","effectiveDate":"2027-01-02","changed":true,"cancelledPolicyIds":[]}`.
  Existing employee amounts and financial history remain untouched. POST can configure
  a new family after reset.

Invalid input returns 400, unauthenticated 401, forbidden 403, hidden or missing resources
404 and conflicting dates or attempts to shorten an already discontinued version 409.
A failure rolls back the entire reset. Never interpret errors as system defaults.

## Integration

Existing clients require no changes. New screens should render all policies, show the
empty default, confirm family cancellation explicitly and refresh effective data for
the intended date. Today's policy still applies on reset day.

Sales, Recovery and compensation consumers must validate tenant, branch and employee
assignment at the transaction date, follow the backend locking protocol and resolve
effectiveBonus with the same transaction client and authorized scope. Retain each
version id, policy_key, qualifying inputs and terms for reproducibility. Reuse the
single-policy helper only after eligibility and stacking rules are approved. Accrual,
commission, approval, payment, settlement and accounting require separate workflows.
