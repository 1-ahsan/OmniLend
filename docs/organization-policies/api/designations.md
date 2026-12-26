# Designation management — HTTP API

[Policy index](../README.md) · [Common contract and errors](../README.md#http-contract) · [Role matrix](../technical/authorization-rbac.md) · [Rules](../technical/business-rules.md)

Base path `/api/organization-policies/designations`. Each path below is relative to this base. The final column describes `data`.

| Method and path | Permission | Input and result |
| --- | --- | --- |
| `GET /` | `designation:view` | Page filtered by scope, branch, activity and name |
| `GET /:id` | `designation:view` | Visible designation |
| `POST /` | `designation:create` | Name and optional owner scope → new designation |
| `PUT /:id` | `designation:update` | Name only → renamed designation |
| `PATCH /:id/deactivate` | `designation:deactivate` | Empty object → inactive designation |
| `PATCH /:id/reactivate` | `designation:reactivate` | Empty object → active designation |

## Example POST

```json
{
  "name": "Service coordinator"
}
```

## Scope and input

List with `scope=all|tenant|branch|system|custom`, `branchId`, `active=true|false` and `search` (up to 100 characters before trimming, no NUL). Search matches a literal case-insensitive substring. Tenant means a null branch, including system rows. A branch filter matches that branch exactly. Filters intersect. Results sort by lowercase name then ID.

POST requires `name`. An owner can omit `branchId` or send null for a tenant-wide designation, or select a live active branch. A manager must omit it and have an active assignment. PUT accepts only `name`. Both PATCH actions accept an empty object or no body. There is no move or delete operation.

[Name checks](../../../services/api/src/modules/organization-policies/domain/entities/Designation.js) apply NFKC, trim and collapse whitespace. The result must contain a letter or number, fit 100 UTF-16 units and contain no remaining control or formatting characters. Reserved system names and manager/operator aliases are rejected even with punctuation variations. Custom names remain reserved while inactive.

## Returned designation

Rows include `id`, `tenant_id`, nullable `branch_id`, `name`, `system_code`, `is_system`, `is_login_eligible`, `is_active`, `created_by`, `created_at` and `updated_at`. New custom designations are active and cannot grant login. See [employee assignment](../../organization-management/technical/business-rules.md#employee-lifecycle-and-pay).

Protected system edits and attempts to modify visible tenant-wide rows as a manager give 403. Invisible targets give 404. Duplicate names, active employee dependencies and missing owner recipients for manager changes give 409. A repeated state or identical normalized name returns the existing row without another event.

[Router](../../../services/api/src/modules/organization-policies/presentation/routers/designationRouter.js) · [Controller](../../../services/api/src/modules/organization-policies/presentation/controllers/DesignationController.js) · [Operations](../../../services/api/src/modules/organization-policies/application/usecases/designation/)
