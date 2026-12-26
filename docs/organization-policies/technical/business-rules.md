# Policy resolution

[API index](../README.md) · [Service](../../../services/api/src/modules/organization-policies/application/services/OrganizationPolicyService.js) · [System values](../../../services/api/src/modules/organization-policies/domain/entities/PolicyDefaults.js)

## Time and history

Versions include the start and exclude the end. A null end is open. Distinguish a stored version, a list filtered to the present and an effective result. A system fallback creates no database row and has `configured=false`. Use an effective read to discover inheritance.

| Consumer | First matching scope, in order | Missing configuration |
| --- | --- | --- |
| Salary | designation → tenant → system | Minimum 0.00, no maximum |
| Manager capacity | branch → tenant → system | Unlimited per branch |
| Attendance | tenant calendar date → system | Asia/Karachi, no enforced schedule |
| Bonus | all matching designation-linked families on the date | Empty list |
| Participation | open tenant version → system | All three limits unlimited |

Salary and capacity compare instants. A date-only `YYYY-MM-DD` input resolves to midnight in the zone applicable on that date. An explicit instant uses `YYYY-MM-DDTHH:mm` with optional seconds and up to three fractional digits, then Z or a signed HH:mm offset. Prefer explicit UTC for an exact instant. [Input validation](../../../services/api/src/modules/organization-policies/application/validators/PolicyValidator.js) has [edge cases](../implementation-issues.md).

Salary accepts historical starts. Both pay bounds are inclusive. Publication leaves existing salaries unchanged. Manager capacity writes apply immediately. Count active assigned managers separately per branch, excluding the employee being validated when appropriate. A tenant ceiling skips branches with overrides. Removing an override checks the newly exposed ceiling before commit.

Salary, capacity and attendance inserts can fill a gap up to the next surviving start. Replacements require an open predecessor and a later start. Database exclusions guard concurrent overlap. [Bonus succession](../api/bonus-policies.md) has separate family rules.

## Reset options

For salary, capacity, attendance and bonus PATCH reset, omit the body or send an object. `scheduled` defaults to `preserve`. Use `cancel` to also end future versions in scope. Optional `reason` must be nonblank text up to 500 characters before trimming, without NUL.

```json
{"scheduled":"preserve","reason":"Return to inherited settings"}
```

Salary and capacity end immediately. Attendance preserves today and ends tomorrow, subject to timezone safety. These three return the effective resolution plus `changed` and `cancelledPolicyIds`. A completed reset in the same mode returns false and an empty cancellation list without another audit. Changing mode on replay gives 409. The legacy [override removal](../api/manager-limits.md) has a different response. Bonus reset acts on a policy key and can shorten several versions. Participation uses a new all-null version that remains configured.

## Working calendar

[Calendar resolution](../../../services/api/src/modules/organization-policies/infrastructure/repositories/PostgresCalendarRepository.js) evaluates the incoming local date at schedule transitions and uses Asia/Karachi for gaps. A westward change can extend the prior business day. Keep calendar dates distinct from UTC timestamps.

- Without a schedule, every non-holiday is a working day and arrival classification returns null.
- With a schedule, the ISO weekday must be selected and the date free of live holidays. Arrival through opening plus grace counts as present, later as late. A closed day or a timezone transition putting the cutoff at or after closing gives 409. These helpers do not persist clock records.
- [Scheduled transfers](../../organization-management/technical/employee-transfers.md) use calendar midnight, including nonworking days. A later calendar edit does not reschedule an existing transfer.

## Bonus and participation

Different bonus keys may apply together. [Bonus calculation](../../../services/api/src/modules/organization-policies/domain/entities/BonusPolicy.js) checks the qualifying threshold then applies the fixed amount or percentage. Integer arithmetic rounds percentage results once to cents, half up. At 2.5% a qualifying 100.20 yields 2.51. Publication does not credit earnings.

[Participation limits](../api/participation-limits.md) count identities across branches. Zero blocks new participation in that category. Lowering a threshold leaves existing records intact. See [draft enforcement](module-integration.md#sale-draft-participation).
