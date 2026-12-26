# Participation limits — HTTP API

[Policy index](../README.md) · [Common contract and errors](../README.md#http-contract) · [Role matrix](../technical/authorization-rbac.md) · [Rules](../technical/business-rules.md)

Base path `/api/organization-policies/participation-limits`. Each path below is relative to this base. The final column describes `data`.

| Method and path | Permission | Input and result |
| --- | --- | --- |
| `GET /effective` | `participation-limit:view` | Current resolution |
| `GET /` | `participation-limit:view` | Version history page |
| `POST /` | `participation-limit:manage` | Complete limit set → first version |
| `PUT /:id` | `participation-limit:manage` | Current ID and complete set → successor |

## Example POST

```json
{
  "maxCustomerParticipation": 2,
  "maxGuarantorParticipation": null,
  "maxCombinedParticipation": 4
}
```

## Immediate publication

All four actions require an owner. Both writes require exactly the three fields below. Each independently accepts null for unlimited or a JSON integer from zero through 2147483647. Zero prohibits new participation in that category. Scope is the authenticated tenant across all branches. Client scheduling and person identifiers are unsupported.

POST is for a tenant without a stored open version. PUT targets the current version UUID. A concurrent publication or stale ID returns 409 with `code` equal to `STALE_PARTICIPATION_POLICY`. Reload the effective result and review again. Reset by replacing all three values with null. An explicit unlimited version remains configured. The first all-null POST is a creation.

## Reads and impact

History accepts only `page` and `limit` and lists newest first. Stored responses use camelCase, including `id`, `createdBy`, `effectiveFrom`, `effectiveTo` and all three limits. UTC timestamps retain six fractional digits. The open row has a null end. Effective returns `{source, configured, policy}`. Before publication the source is system, configured is false and the policy has null ID and three null limits. The effective handler does not consume query parameters.

Reducing a limit preserves existing participation. See [sale draft checks](../technical/module-integration.md#sale-draft-participation) for the distinct 409 at consumption. No count endpoint is mounted.

[Router](../../../services/api/src/modules/organization-policies/presentation/routers/participationLimitRouter.js) · [Controller](../../../services/api/src/modules/organization-policies/presentation/controllers/ParticipationLimitController.js) · [Operations](../../../services/api/src/modules/organization-policies/application/usecases/participation/)
