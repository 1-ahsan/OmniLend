# Organization policy integration

[Policy index](../../../../../docs/organization-policies/README.md)

Use Bearer authentication and JSON under `/api/organization-policies`. The session supplies tenant and actor. See the [role matrix](../../../../../docs/organization-policies/technical/authorization-rbac.md) for all seven families.

[Designations](../../../../../docs/organization-policies/api/designations.md) use separate action grants. Assigned managers may maintain custom titles in their own active branch. Owners may maintain custom titles throughout the organization. System titles are protected.

The four versioned families below use `:view` for reads and `:manage` for owner writes. Managers read within their authorized scope, including only their own active branch for capacity. Authorized operators can read attendance and holidays. Only owners can request history or explicit evaluation dates.

| Resource and full contract | Permission prefix | GET /effective scope | Resolution and system result |
|---|---|---|---|
| [salary-policies](SALARY_API.md) | salary-policy | optional designationId | designation → tenant → system, min_salary "0.00", max_salary null |
| [manager-limits](MANAGER_LIMITS_API.md) | manager-limit | optional branchId | branch → tenant → system, max_active_managers null |
| [attendance-policies](ATTENDANCE_API.md) | attendance-policy | tenant | tenant → system, Asia/Karachi, schedule_enforced false, null hours, weekdays and grace |
| [bonus-policies](BONUS_API.md) | bonus-policy | required designationId | all matching designation versions or system with policies [] |

## Routes for the four versioned families

Success uses `{"success":true,"data":...}`. POST returns 201, other successes 200.

- GET / lists persisted versions in `{items,page,limit}`. Use page and limit for paging,
  history=true for past, scheduled and cancelled rows. GET /:id reads one stored
  version except for manager limits, where the list supplies version IDs.
- GET /effective returns `{source,configured,effectiveAt,policy}` or, for bonuses,
  `{source,configured,policies}`. Omit at for now. Supply at=YYYY-MM-DD for a tenant
  date. Salary and capacity also accept ISO timestamps with offset. Ranges include
  the start and exclude the end. Null effective_to means open-ended.
- GET /applicable/:scope uses a designation UUID for salary or a branch UUID for capacity and returns the resolved policy directly.
  GET /applicable/:designationId returns a bonus array. Attendance GET /current
  returns the direct schedule. These reads remain available.
- POST / creates a configuration. PUT /:id publishes a successor in the same scope.
  Both return a stored version. Use version UUIDs for writes. Example POST bodies follow.
- PATCH /:id/reset accepts optional `{"scheduled":"preserve","reason":"Policy review"}`.
  Reason is nonblank when supplied, up to 500 characters. Preserve is the default.
  Confirm cancel explicitly before sending it. It empties future intervals in the
  same scope or bonus family while retaining history.
- Legacy manager DELETE /:id/override preserves scheduled versions and returns
  the inherited row or null. Bonus PATCH /:id/discontinue accepts optional effectiveTo
  and returns the closed latest version.
- Independent holidays use holiday:view and holiday:manage. GET /holidays and
  GET /holidays/:id read entries. POST /holidays takes holidayDate and name.
  PATCH /holidays/:id/cancel accepts cancellationReason. No holidays are seeded.

## Configuration examples

| Resource | JSON and scope |
|---|---|
| Salary | `{"minSalary":"10.00","maxSalary":"500.00"}` plus optional designationId on creation and effectiveFrom for scheduling |
| Capacity | `{"maxActiveManagers":3}` plus optional branchId on creation. Writes are immediate |
| Attendance | `{"officeStart":"09:00","officeEnd":"17:00","workingDays":[1,2,3,4,5],"timezone":"Asia/Karachi","graceMinutes":10,"effectiveFrom":"2030-07-01"}` |
| Bonus | `{"name":"Recovery","bonusType":"RECOVERY","calculationType":"PERCENTAGE","percentage":"2.50","designationIds":["<uuid>"],"effectiveFrom":"2030-07-01"}` or FIXED_AMOUNT with fixedAmount in place of percentage |

## Frontend behavior

- Render source and configured. System results have configured=false and no stored
  ID. Allow onboarding without setup. Use POST to override an inherited value.
  Never reset a parent version when the intended scope has no override.
- Null maxima remove only organizational ceilings. Keep money precision, subscription,
  account and branch checks. Salary history may have a null salary_policy_id with
  policy_source=system or an unknown legacy source. Unconfigured attendance returns
  200 with no enforced schedule. Empty bonuses grant nothing. Show every match
  separately without summing or changing employee balances.
- Reset current salary and capacity immediately. Attendance and bonus changes from
  reset take effect next tenant calendar day. Scheduled successors may still apply.
  Reset returns effective data plus changed and cancelledPolicyIds, except bonus
  returns `{policyKey,effectiveDate,changed,cancelledPolicyIds}`. Bonus cancel targets
  the entire selected family including its current version. Refresh list, history
  and effective data after writes. Repeated unchanged resets create no events.
- Display the error message. Handle 400 invalid input, 401 authentication, 403
  forbidden, 404 missing or hidden resource, 409 overlap, unsafe dates or capacity
  conflict, 422 salary violation in the consuming employee operation and 500 unexpected failure. Never substitute system
  values on request failure. A capacity conflict requires explicit staffing or policy action.

## Participation limits

[Participation limits](PARTICIPATION_LIMITS_API.md) are tenant-wide. Only Owners can view or publish them. All draft writers are subject to enforcement.
