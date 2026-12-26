# Salary policies — HTTP API

[Policy index](../README.md) · [Common contract and errors](../README.md#http-contract) · [Role matrix](../technical/authorization-rbac.md) · [Rules](../technical/business-rules.md)

Base path `/api/organization-policies/salary-policies`. Each path below is relative to this base. The final column describes `data`.

| Method and path | Permission | Input and result |
| --- | --- | --- |
| `GET /` | `salary-policy:view` | Current page or owner history |
| `GET /applicable/:scope` | `salary-policy:view` | Designation UUID → direct resolved policy |
| `GET /effective` | `salary-policy:view` | Optional designation and time → resolution |
| `PATCH /:id/reset` | `salary-policy:manage` | Reset options → resolution and reset outcome |
| `GET /:id` | `salary-policy:view` | Visible stored version |
| `POST /` | `salary-policy:manage` | Range and optional scope → stored version |
| `PUT /:id` | `salary-policy:manage` | Replacement range → new version |

## Example POST

```json
{
  "minSalary": "35000.00",
  "maxSalary": "90000.00"
}
```

## Scope and input

List accepts `designationId`, `default=true|false` and owner-only `history=true`. Default selects only tenant rows. Combining it with a specific designation yields no matches. Without history the list shows stored versions effective now. Owners can retrieve historical versions by ID. Managers see only current tenant or visible designation versions.

POST requires `minSalary` and `maxSalary` and accepts optional `designationId` (null or omitted for tenant). PUT requires both bounds, retains scope and closes an open-ended predecessor. Both accept `effectiveFrom` as a [policy instant](../technical/business-rules.md#time-and-history), defaulting to database time. No general ban on historical starts is enforced. The successor must start after its predecessor. Use nonnegative decimal strings or numbers with 1–10 whole digits and up to two decimal places. Minimum cannot exceed maximum.

## Resolution and conflicts

`GET /effective` takes optional `designationId` and owner-only `at`. Omit designation for the tenant result. The applicable path requires its UUID and also permits owner `at`. Both verify visibility. Resolution adds `source`, `configured`, `effectiveAt` and `policy`. Direct results carry source and configuration on the policy itself. Stored fields include `designation_id`, `min_salary`, `max_salary` and [version metadata](#response-example). A list or ID read can also carry `designation_branch`. Read bounds as decimals.

An inactive target designation, overlap, stale successor or invalid reset gives 409. Out-of-range employee pay gives 422 in the consuming employee operation. Publishing a tighter range does not change pay. [Reset](../technical/business-rules.md#reset-options) ends the current version immediately.

## Response example

A system resolution with no matching configuration has the following shape. Configured rows add ID, tenant, creator, creation time, effective interval and any reset metadata.

```json
{"success":true,"data":{"source":"system","configured":false,"effectiveAt":"2030-03-01T00:00:00.000Z","policy":{"source":"system","configured":false,"id":null,"min_salary":"0.00","max_salary":null}}}
```

[Router](../../../services/api/src/modules/organization-policies/presentation/routers/policyRouter.js) · [Controller](../../../services/api/src/modules/organization-policies/presentation/controllers/PolicyController.js) · [Operations](../../../services/api/src/modules/organization-policies/application/usecases/policy/)
