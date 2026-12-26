# Organization management — Frontend integration

[Guide index](../README.md) · [Branch API](../api/branches.md) · [Tenant API matrix](../api/tenants.md) · [Authentication](../../system-foundations/api/authentication.md)

## Session and navigation

See the [tenant admin findings](../implementation-issues.md#tenant-management) for current gaps and proposed checks.

Use the normal access token and current effective permissions. Enable individual controls only for a platform administrator with the matching permission. Overview and list permissions are independent. An update grant does not authorize suspension. The API checks again on every request.

The [admin service](../../../apps/admin-panel/apps/web/src/services/tenantService.js) uses the singular `/api/tenant` path. Keep the Bearer header and JSON content type. The [API CORS configuration](../../../services/api/src/app.js) permits `Idempotency-Key` for its configured localhost and loopback origins on ports 4271–4273. Verify the deployed origin and proxy header forwarding before integration.

## Registration and first sign-in

1. Submit the [registration body](../api/tenants.md). Wait for 201 and capture the credential fields before dismissing the form.
2. Present the temporary password and expiry once to the authorized issuer for secure delivery. Keep the response out of persistent browser storage, application logs, analytics and caches. The server uses `Cache-Control: no-store`.
3. The owner signs in with the registration email and temporary password. Follow the [password replacement flow](../../system-foundations/api/authentication.md) before requesting ordinary tenant access. The [temporary password generator](../../../services/api/src/system-foundations/users/Infrastructure/Security/TemporaryPassword.js) defaults to 24 hours via `TEMPORARY_PASSWORD_TTL_HOURS`.
4. If the response is lost, reconcile registration through authorized reads. Registration has no replay key. The tenant API cannot retrieve the temporary password.

**Current handoff gap.** [AddTenantModal](../../../apps/admin-panel/apps/web/src/modules/tenants/components/AddTenantModal.jsx) awaits creation and refreshes without consuming the response. The existing form therefore discards the one-time credential. Confirm a secure delivery procedure before relying on this screen for onboarding.

## Editing and lifecycle

- Build a profile payload explicitly. Avoid spreading a GET response into PUT. Omit `subscriptionDue` on edits. For compatibility, [EditTenantModal](../../../apps/admin-panel/apps/web/src/modules/tenants/components/EditTenantModal.jsx) requires a date and echoes the first ten characters of the serialized value, or an empty string for null. A changed value is rejected. A PostgreSQL DATE can serialize as an ISO timestamp shifted by the server time zone. Use calendar-date inputs for writes.
- Keep package values uppercase. Both registration and edit selects currently offer BASIC, STANDARD and PREMIUM. Preserve an existing ENTERPRISE value when editing another field.
- Compare lowercase lifecycle values. [TenantTable](../../../apps/admin-panel/apps/web/src/modules/tenants/components/TenantTable.jsx) checks uppercase `ACTIVE` for styling while [TenantStatusModal](../../../apps/admin-panel/apps/web/src/modules/tenants/components/TenantStatusModal.jsx) checks lowercase `active`. Show suspension only for active tenants and activation or deletion only for suspended tenants.
- [DeleteTenantModal](../../../apps/admin-panel/apps/web/src/modules/tenants/components/DeleteTenantModal.jsx) sends a bodyless DELETE. Confirm permanent loss of access and history retention. Refresh list, detail and overview after mutations. A repeated deletion returns 404. Refresh eligibility on 409.

## Payment retries

The current tenant service has no payment helper. For a payment UI, create one opaque key per intended payment and retain it with the exact payload until the outcome is known. Do not include personal data in the key. Disable repeat submission while the request is pending.

| Result | Client action |
| --- | --- |
| 200 | Accept the original success. Refresh detail for the latest state because a replay can return an older snapshot. |
| Timeout or uncertain 500 | Retry the same tenant, body and key. A new key represents another attempt to record a payment. |
| 400 | Correct the invalid amount, calendar date or key. |
| 409 | Check the current date and original request. Do not switch keys just to bypass a conflict. |
| 401, 403 or 404 | Resolve access or target availability before proceeding. |

The response contains the tenant. There is no HTTP ledger browser, receipt lookup or reversal operation. Keep the client’s payment confirmation distinct from the current profile.

## Owner portal branches

Use the [branch contract](../api/branches.md) for a tenant owner. Gate list, detail and overview on `branch:view`, creation on `branch:create`, editing and both status changes on `branch:update`, and deletion on `branch:delete`. Keep tenant and actor identifiers out of forms.

- The [owner portal service](../../../apps/owner_portal/src/modules/branches/services/branchService.js) consumes unwrapped data. Map snake_case rows to camelCase [form fields](../../../apps/owner_portal/src/modules/branches/branchFields.js). Keep codes as strings and omit them completely when editing. Submit opening dates as calendar dates. Verify the API time zone before slicing serialized timestamps, which can shift the displayed day.
- Manager names come from a separate manager request. If access is denied or the request fails, show information as unavailable. An empty successful assignment list means unassigned. The overview reports aggregate counts.
- Check package capacity separately from permission failures. Inactive branches consume capacity. On 409, present the specific [closure blocker](business-rules.md#branch-closure-checks) and refresh before retrying. Deactivation cannot bypass a shared blocker.
- Before deactivation, explain that pending corrections will be withdrawn but drafts retained. **Before DELETE, explicitly confirm permanent loss of all saved branch drafts, provisional profiles, request receipts and draft audit history.** Explain that participation slots are released, pending corrections are withdrawn and the branch code remains reserved. The owner receives no general draft-discard privilege.
- Bodyless PATCH and DELETE are supported. Avoid personal details in optional reasons because they enter branch audit metadata. On success verify the returned ID and status or deletion timestamp. Refresh list, detail, overview and affected selectors. After an uncertain network result, re-read the branch before repeating the operation.

See [current implementation issues](../README.md#branch-implementation-issues) for differences between these requirements and the current screen.

## Owner portal managers

Use the [manager matrix](../api/managers.md) for action permissions and the [portal service](../../../apps/owner_portal/src/modules/managers/services/managerService.js) for unwrapped responses. Filter locally. Load branch names, designation labels, employment history and transfers independently. Keep unavailable resources distinct from an explicit null assignment. Use the detail response for sensitive fields and refresh after writes because summaries omit them.

- [Form mapping](../../../apps/owner_portal/src/modules/managers/managerFields.js) sends changed editable fields only. Use the [assignment operations](business-rules.md#assignment-through-employee-management) for placement and transfers. Termination uses the employee route with a reason. Re-read pending transfers and capacity after conflicts.
- Follow [account lifecycle](../../system-foundations/api/account-lifecycle.md) and [first login](../../system-foundations/api/authentication.md). Present issued credentials once to the authorized owner for secure delivery. Keep them out of logs, drafts, persistent state and navigation parameters. Clear them on dismissal. Use the server expiry. The [temporary password configuration](../../../services/api/src/system-foundations/users/Infrastructure/Security/TemporaryPassword.js) defaults to 24 hours.
- An existing login can reactivate without credentials. If its temporary password expired, reset separately. On uncertain POST or reset results, refresh before issuing again. A second reset supersedes the first password. See [integration caveats](../README.md#manager-implementation-issues).

## Owner portal employees

Use the [employee API matrix](../api/employees.md) for grants and the [portal service](../../../apps/owner_portal/src/modules/employees/services/employeeService.js) for unwrapped data. The portal pages through 20 records at a time and filters ordinary staff and operators locally. Keep active, inactive and terminated states separate from login status and eligibility. Route managers to [Manager Management](../api/managers.md). Treat restricted histories as unavailable, distinct from empty results.

- Resolve branch and designation before saving. [Profile fields](../../../apps/owner_portal/src/modules/employees/employeeFields.js) exclude bonus and prevent login email edits. Refresh detail after writes. Check salary using decimal strings and load [salary history](../../../apps/owner_portal/src/modules/employees/services/salaryHistory.js) separately.
- Confirm login changes, termination and rehire. [Employment actions](../../../apps/owner_portal/src/modules/employees/services/employment.js) refresh employee and policy data before submission. A preflight read cannot guarantee freshness at commit. On 409 or 422 reload state before asking for another decision.
- [Operator reset](../../../apps/owner_portal/src/modules/employees/services/operatorAccount.js) requires the appropriate grants and active employment and account. Expired temporary credentials may make `login_eligible` false while reset remains available. Deliver temporary credentials once, clear them on dismissal and keep them out of logs, drafts, analytics and storage. Follow [password replacement](../../system-foundations/api/authentication.md). Never automatically retry issuance after an uncertain result.
- [Transfer forms](../../../apps/owner_portal/src/modules/employees/services/employeeTransfer.js) precheck destination and salary. Display the server’s effective instant with its time zone. Keep the source assignment until completion, refresh pending status before cancellation and show recorded failure reasons. See [worker behavior](employee-transfers.md).
