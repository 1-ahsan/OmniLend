# Participation limits

[Policy index](../../../../../docs/organization-policies/README.md) · [Route reference](../../../../../docs/organization-policies/api/participation-limits.md)

Use Bearer authentication under `/api/organization-policies/participation-limits`. Only an active tenant Owner with the corresponding permission may access these routes. The authenticated session determines the tenant. Policy access is independent of draft permissions.

| Method and relative path | Permission | Response data |
| --- | --- | --- |
| GET /effective | participation-limit:view | 200 with source, configured and policy |
| GET / | participation-limit:view | 200 with items, page and limit, newest versions first |
| POST / | participation-limit:manage | 201 with the first configured version |
| PUT /:id | participation-limit:manage | 200 with a new version replacing the specified current UUID |

Success responses wrap the result in `{"success":true,"data":...}`. History accepts only positive integer page and limit parameters, defaulting to 1 and 20 with a maximum page size of 100. Each stored version has id, createdBy, effectiveFrom and effectiveTo in addition to the three limits. Timestamps use UTC with microseconds. The current policy has a null end. Each historical interval includes the start and excludes the end.

Both write methods require a complete JSON object. Each value independently accepts null for unlimited or an integer from 0 through 2147483647. Zero blocks new participation in that category. No branch, Person, tenant or scheduling fields are accepted.

```json
{
  "maxCustomerParticipation": 2,
  "maxGuarantorParticipation": null,
  "maxCombinedParticipation": 3
}
```

Before first publication, source is system, configured is false and policy has a null id and three null limits. Publication is immediate. Subsequent effective reads return source tenant and configured true. To reset, PUT all three values as null using the latest id. The reset retains history and is an explicit tenant version. Reductions never cancel existing participation.

Invalid input returns 400. Authentication and authorization failures return 401 or 403. A duplicate initial publication or a replacement with an outdated or unavailable UUID returns 409.

```json
{"message":"Participation policy changed","code":"STALE_PARTICIPATION_POLICY"}
```

Reload the effective policy and review the changes before retrying. Publication, audit and notifications to eligible Owners commit atomically. Policy writes take the tenant lock first. The open version is authoritative after that lock, even if the transaction began before a competing publication. Replacement uses one database clock boundary at least one microsecond after the prior start.

## Enforcement contract

The sole current source is saved Sale Draft participation across every branch of the tenant, including inactive branches. See the [draft API](../sales/sale-draft/README.md) for conflict handling. No public count endpoint exists.

Use the exported participationLimitService with the business transaction's client after locking the authenticated tenant FOR UPDATE and the scoped branch FOR SHARE. Check lifecycle status, permissions, ownership and expected source version. Pass only unique resolved participants with position and protected lookup, and only a verified source draft UUID or null. Never accept a lookup or an exclusion identifier directly from request data.

- getEffectiveLimits(tenantId, client) returns the current policy or the unlimited default.

[Sale Draft wiring](../sales/sale-draft/sale-draft.module.js#L19) supplies the effective-limit reader to [DraftParticipation](../sales/sale-draft/application/DraftParticipation.js). The following operations belong to Sale Draft.

- The [draft repository](../sales/sale-draft/infrastructure/PostgresSaleDraftRepository.js#L36) method `counts(lookups, sourceDraftId)` groups remaining draft rows by protected identity. Missing identities have zero counts. Combined equals customer plus guarantor. Keep the resulting map internal.
- assertDraftMutationAllowed(actor, previous, proposed, sourceDraftId, client) checks each increasing category. A role change checks the newly acquired role, even when combined exposure is unchanged.
- assertApprovalAllowed(actor, participants, sourceDraftId, client) strictly checks every final role and combined limit. Excluding the verified source before adding the final set prevents counting the same obligation twice.

Proposed future integration, pending policy approval. Before financial workflows go live, add authoritative submitted applications and unresolved approved, overdue and defaulted obligations to counting. Transfer contributions atomically during lifecycle transitions and release them on rejection or financial resolution. Retain the correction and reviewed-version checks at approval. Strict submission rules and cancelled-contract resolution remain undecided. There is no submission, approval or settlement implementation here.

Deploy migration 054 before enabling these routes or draft writes. The migration leaves existing drafts intact. Check for saved drafts on previously deleted branches separately and obtain remediation approval before deleting any such records.
