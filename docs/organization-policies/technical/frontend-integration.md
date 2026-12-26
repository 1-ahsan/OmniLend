# Owner portal integration

[Contract](../README.md#http-contract) · [Permissions](authorization-rbac.md) · [Review findings](../implementation-issues.md)

| Surface | Existing client | Integration rule |
| --- | --- | --- |
| Designations | [Designation service](../../../apps/owner_portal/src/modules/designations/services/designationService.js) | Keep scope fixed on edits. Show status and system protection independently. |
| Pay | [Salary service](../../../apps/owner_portal/src/modules/organizationPolicies/services/salaryService.js) | Preserve decimal strings and distinguish stored from inherited ranges. Confirm the effective date's timezone. |
| Staffing | [Manager capacity](../../../apps/owner_portal/src/modules/organizationPolicies/services/managerCapacityService.js) | Label tenant defaults per branch. Show unlimited explicitly. Recheck the effective result after removal. |
| Calendar | [Attendance](../../../apps/owner_portal/src/modules/organizationPolicies/services/attendanceService.js) and [holidays](../../../apps/owner_portal/src/modules/organizationPolicies/services/holidayService.js) | Preserve date strings and ISO weekdays. Avoid browser-local conversion. Refresh both schedule and exceptions after changes. |
| Incentives | [Bonus reads](../../../apps/owner_portal/src/modules/organizationPolicies/services/bonusService.js) and [lifecycle](../../../apps/owner_portal/src/modules/organizationPolicies/services/bonusLifecycleService.js) | Group by policy key, submit version IDs and distinguish discontinuation from family reset. |
| Participation | [API contract](../api/participation-limits.md) | No matching direct portal service found. Keep zero distinct from null. PUT the latest ID and all three limits. |

Use authenticated requests and unwrap `data` once. Keep pagination and filters when refetching. Render a generated fallback without edit controls tied to a nonexistent ID. For a new override, POST into the chosen scope. For replacement, send only mutable fields and retain the returned successor ID.

On 409 refresh both history and effective state before offering another submission. A stale participation version requires a fresh decision. A draft capacity conflict belongs on the reported participant. Preserve unsaved input on validation failures and discard inaccessible scope data after an authorization change. Never infer permission from a visible row.
