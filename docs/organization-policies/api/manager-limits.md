# Manager capacity — HTTP API

[Policy index](../README.md) · [Common contract and errors](../README.md#http-contract) · [Role matrix](../technical/authorization-rbac.md) · [Rules](../technical/business-rules.md)

Base path `/api/organization-policies/manager-limits`. Each path below is relative to this base. The final column describes `data`.

| Method and path | Permission | Input and result |
| --- | --- | --- |
| `GET /` | `manager-limit:view` | Scoped page or owner history |
| `GET /applicable/:scope` | `manager-limit:view` | Branch UUID → direct resolved limit |
| `GET /effective` | `manager-limit:view` | Optional branch and time → resolution |
| `PATCH /:id/reset` | `manager-limit:manage` | Reset options → resolution and reset outcome |
| `DELETE /:id/override` | `manager-limit:manage` | Branch version only → inherited policy or null |
| `POST /` | `manager-limit:manage` | Maximum and optional scope → stored version |
| `PUT /:id` | `manager-limit:manage` | Replacement maximum → new version |

## Example POST

```json
{
  "maxActiveManagers": 3
}
```

## Capacity and scope

List filters are `branchId`, `default=true|false` and owner-only `history=true`. Default selects tenant versions. A branch filter selects exact overrides. Assigned managers can only query their own active branch. Their list hides the inherited tenant row while an override applies. There is no detail GET by version ID.

POST requires `maxActiveManagers`, an integer from 1 to 2147483647, with optional `branchId` (null or omitted for the tenant). PUT accepts only the maximum and replaces the open version in its original scope. Both take effect immediately. Supplying `effectiveFrom` is invalid. Stored data includes `id`, `tenant_id`, `branch_id`, `max_active_managers`, creator, creation time, effective interval and reset metadata.

## Resolution and removal

`GET /effective` accepts `branchId` and owner-only `at` as a [policy instant](../technical/business-rules.md#time-and-history). Omission means tenant default for an owner and assigned branch for a manager. Data contains `source`, `configured`, `effectiveAt` and `policy`. The applicable path accepts a branch UUID without query fields and returns the policy with source and configuration directly. Even historical evaluation requires a currently active branch.

[Reset](../technical/business-rules.md#reset-options) accepts a tenant or branch version and resolves inheritance immediately. Legacy DELETE accepts only a branch version, ignores request data, preserves schedules and returns null when inheritance is unlimited. It records removal without a reset mode, so repeating a legacy removal of that closed row can give 409.

The tenant ceiling applies separately to each inheriting branch. A lower ceiling or inherited fallback below current staffing gives 409 with branch, count and limit. Overlap and invalid succession also give 409. A tenant ID in place of a branch override on DELETE is not a valid target. An existing tenant-wide version passed to DELETE gives 400.

[Router](../../../services/api/src/modules/organization-policies/presentation/routers/policyRouter.js) · [Controller](../../../services/api/src/modules/organization-policies/presentation/controllers/PolicyController.js) · [Operations](../../../services/api/src/modules/organization-policies/application/usecases/policy/)
