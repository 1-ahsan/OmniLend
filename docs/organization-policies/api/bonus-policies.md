# Bonus policies — HTTP API

[Policy index](../README.md) · [Common contract and errors](../README.md#http-contract) · [Role matrix](../technical/authorization-rbac.md) · [Rules](../technical/business-rules.md)

Base path `/api/organization-policies/bonus-policies`. Each path below is relative to this base. The final column describes `data`.

| Method and path | Permission | Input and result |
| --- | --- | --- |
| `GET /` | `bonus-policy:view` | Filtered page of visible versions |
| `GET /applicable/:designationId` | `bonus-policy:view` | Designation and optional owner date → array |
| `GET /effective` | `bonus-policy:view` | Required designation and optional owner date → resolution |
| `PATCH /:id/reset` | `bonus-policy:manage` | Reset options → family outcome |
| `GET /:id` | `bonus-policy:view` | Visible stored version |
| `POST /` | `bonus-policy:manage` | Terms and designations → first version |
| `PUT /:id` | `bonus-policy:manage` | Replacement terms → successor |
| `PATCH /:id/discontinue` | `bonus-policy:manage` | Optional end date → shortened version |

## Example POST

```json
{
  "name": "Recovery incentive",
  "bonusType": "RECOVERY",
  "calculationType": "PERCENTAGE",
  "percentage": "2.5000",
  "minimumQualifyingAmount": "100.00",
  "designationIds": [
    "10000000-0000-4000-8000-000000000001"
  ],
  "effectiveFrom": "2030-03-01"
}
```

## Terms and coverage

POST and PUT require `name` (nonblank, at most 120), `bonusType` (SALES, RECOVERY, TARGET_ACHIEVEMENT or OTHER), `calculationType`, one matching rate, `designationIds` (nonempty distinct UUIDs) and `effectiveFrom`. Optional fields are `description` (nullable, up to 500), `minimumQualifyingAmount` (nullable, nonnegative) and `effectiveTo` (nullable, exclusive and later than start). Dates use the tenant calendar. New links require active designations and active associated branches.

`FIXED_AMOUNT` requires a positive `fixedAmount` and no percentage. `PERCENTAGE` requires `percentage` greater than zero through 100, up to four fractional digits and no fixed amount. Money accepts up to ten whole and two fractional digits. Use strings for precision. [Calculation](../technical/business-rules.md#bonus-and-participation) is separate from publication.

## Selection and lifecycle

- List with `bonusType`, `designationId`, `policyKey`, `history`, `active` and `at`. Default is active today. Owner history excludes both active and date filters. Owners can instead query an explicit date or inactive versions. Managers see currently effective versions with only visible designation IDs. An invisible version gives 404.
- Applicable takes a designation UUID in the path. Effective requires `designationId` in the query. Both accept owner-only `at` as a date. Applicable returns an array. Effective returns `{source, configured, policies}`. Multiple families can apply.
- POST starts today or later with a new `policy_key`. PUT retains the key and requires a later start after today. Normally the latest version is shortened and an omitted end inherits its former end. At an exact existing end, the close step is skipped and an omitted end can yield an open interval. Discontinued targets, forbidden backdating and overlap give 409.
- Discontinue accepts optional `effectiveTo` after today, default tomorrow or the scheduled start for a future version. Only the latest version may be shortened. Ending at its future start cancels its effect.
- [Reset](../technical/business-rules.md#reset-options) returns `{policyKey, effectiveDate, changed, cancelledPolicyIds}`. The effective date is tomorrow. Reset shortens current coverage to that date when needed. Cancelled future versions end at their own start. An expired selected version returns unchanged. Selecting a future version requires cancel and affects the family, including today’s version. Shortening a previously discontinued row can fail with 409.

Stored rows include `id`, `tenant_id`, `policy_key`, `designation_ids`, name, description, `bonus_type`, `calculation_type`, `fixed_amount`, `percentage`, `minimum_qualifying_amount`, `effective_from`, `effective_to`, creator and discontinuation metadata.

[Router](../../../services/api/src/modules/organization-policies/presentation/routers/bonusPolicyRouter.js) · [Controller](../../../services/api/src/modules/organization-policies/presentation/controllers/BonusPolicyController.js) · [Operations](../../../services/api/src/modules/organization-policies/application/usecases/bonus/)
