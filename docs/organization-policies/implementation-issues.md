# Organization Policies implementation issues

[Module index](README.md) · [Organization Management register](../organization-management/implementation-issues.md)

Review scope includes route grants, policy selection, date boundaries, tenant filters, competing writes, audit paths and client requests. Confirmation below refers to source behavior or isolated JavaScript checks. Database outcomes and concurrent interleavings were not exercised.

## OP-01 · High · Confirmed check difference, suspected impact · In-flight manager authorization

[Token verification](../../services/api/src/system-foundations/authentication/presentation/middlewares/TokenVerification.js#L13) attaches a token version. [Authentication context](../../services/api/src/system-foundations/authentication/infrastructure/authenticationContext.js#L14) checks due transfers. [Actor refresh](../../services/api/src/modules/organization-policies/infrastructure/repositories/PostgresDesignationRepository.js#L13) rechecks grants, employment and current branch under locks but does not compare the original version or repeat the due-transfer predicate. [Manager creation](../../services/api/src/modules/organization-policies/application/usecases/designation/CreateDesignation.js#L9) derives scope from that refreshed branch.

[Session lookup](../../services/api/src/system-foundations/authentication/infrastructure/repositories/PostgresAuthRepository.js#L28) compares the session version. A [branch move](../../services/api/src/modules/organization-management/employee/application/usecases/Transfers.js#L18) triggers [invalidation](../../services/database/migrations/024_account_lifecycle_security.js#L32). The [employee actor check](../../services/api/src/modules/organization-management/employee/infrastructure/repositories/PostgresEmployeeRepository.js#L89) compares the version again for interactive requests. The policy actor check relies on current employment without that comparison. This is separate from the delegated grant question in [OM-E01](../organization-management/implementation-issues.md#architecture-review).

If a transfer commits between authentication and actor lookup, an authorized request initiated for the old assignment could create a designation in the new branch. No unauthorized write was demonstrated. Expect an invalidated session to require fresh authorization. Test a paused request across transfer and credential reset commits. Recheck session freshness within the transaction if reproduced.

## OP-02 · Medium · Confirmed · Scheduled salary timezone display

[Salary fields](../../apps/owner_portal/src/modules/organizationPolicies/components/SalaryFields.jsx#L25) describe midnight alongside the current zone. [Client lookup](../../apps/owner_portal/src/modules/organizationPolicies/services/salaryService.js#L57) and its preflight at line 86 request today's effective zone. [Server conversion](../../services/api/src/modules/organization-policies/application/services/OrganizationPolicyService.js#L159) uses the selected date. With a scheduled change from Karachi to UTC, midnight for the new schedule is five hours later than Karachi midnight.

The owner should see the zone used to convert the chosen date. Request attendance effective at that date for display and preflight. Test both sides of a scheduled change. The discrepancy concerns preview and confirmation. No incorrect payroll posting was observed.

## OP-03 · Medium · Confirmed · Inconsistent instant validation

[Policy instant](../../services/api/src/modules/organization-policies/application/validators/PolicyValidator.js#L6) accepted `0000-01-01` and `2030-01-01T09:00:00+16:00` in a direct validator check. [Shared dates](../../services/api/src/shared/validation/workforceInputs.js#L18) reject year zero. [PolicyOperation](../../services/api/src/modules/organization-policies/application/usecases/policy/PolicyOperation.js#L16) translates overlap only. A database range error without a status could reach the [generic 500 handler](../../services/api/src/app.js#L108). That HTTP outcome remains unverified.

Reject unsupported years and offsets consistently with 400 before querying. Test salary publication and both effective reads with date-only, explicit-offset and UTC inputs.

## OP-04 · Medium · Open policy decision, confirmed boundary difference · First schedule across midnight

[Publication](../../services/api/src/modules/organization-policies/application/usecases/calendar/PublishAttendancePolicy.js#L15) checks a POST against incoming local today alone. PUT also checks the current business date. With a stubbed tenant day of March 2, 2030 and incoming Los Angeles day of March 1, POST accepted March 1. [Calendar selection](../../services/api/src/modules/organization-policies/infrastructure/repositories/PostgresCalendarRepository.js#L16) can consequently revisit a date already closed under the fallback timezone.

The comparison is confirmed. Whether first publication must preserve the existing day is a policy decision. Clarify the boundary before changing it. If business dates must be monotonic, enforce both bounds and test westward transitions with holidays and pending transfers.

Existing [transfer deadlines](../../services/api/src/modules/organization-management/employee/application/usecases/Transfers.js#L45) use the applicable midnight at scheduling. See [OM-E02 and OM-E05](../organization-management/implementation-issues.md#architecture-review) for separate employee history and scheduling races. Neither establishes a failure of the policy reset path.

## Integration and verification limits

No direct `participation-limits` endpoint reference was found in the inspected application clients. This is a coverage observation, with no confirmed requirement for a portal editor. The [API and draft enforcement](technical/module-integration.md#sale-draft-participation) operate independently of that decision.

[Sale Draft](../../services/api/src/modules/sales/sale-draft/README.md) counts saved draft participation. A strict approval helper does not establish an approval workflow or coverage of future financial obligations. Bonus calculation likewise does not establish accrual or payroll posting. These boundaries carry no additional defect severity.
