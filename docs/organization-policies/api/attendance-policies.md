# Attendance policies — HTTP API

[Policy index](../README.md) · [Common contract and errors](../README.md#http-contract) · [Role matrix](../technical/authorization-rbac.md) · [Rules](../technical/business-rules.md)

Base path `/api/organization-policies/attendance-policies`. Each path below is relative to this base. The final column describes `data`.

| Method and path | Permission | Input and result |
| --- | --- | --- |
| `GET /` | `attendance-policy:view` | Page for a date or owner history |
| `GET /current` | `attendance-policy:view` | Direct policy for the current business date |
| `GET /effective` | `attendance-policy:view` | Optional owner date → resolution |
| `PATCH /:id/reset` | `attendance-policy:manage` | Reset options → next-day resolution and reset outcome |
| `GET /:id` | `attendance-policy:view` | Visible stored version |
| `POST /` | `attendance-policy:manage` | Schedule → stored version |
| `PUT /:id` | `attendance-policy:manage` | Replacement schedule → new version |

## Example POST

```json
{
  "officeStart": "09:00",
  "officeEnd": "17:00",
  "workingDays": [
    1,
    2,
    3,
    4,
    5
  ],
  "graceMinutes": 10,
  "timezone": "Asia/Karachi",
  "effectiveFrom": "2030-03-01"
}
```

## Schedule contract

POST and PUT require `officeStart`, `officeEnd` (24-hour `HH:MM`), `workingDays` (1–7 distinct ISO weekday integers, Monday 1), `graceMinutes` (integer from zero to strictly less than the same-day shift length) and `effectiveFrom` (calendar date). Optional `timezone` is UTC or an accepted IANA region name. It defaults to Asia/Karachi for creation and the prior zone for replacement. Overnight schedules are invalid.

A new start cannot precede today in the proposed zone. Replacement must follow the current business date, the incoming local date and the open predecessor’s start. The next surviving scheduled version bounds a new interval. Overlap, invalid date boundaries, stale replacement and unsafe timezone resets give 409. Invalid times, weekdays or zones give 400.

## Reads and reset

List accepts `history=true|false` and `at=YYYY-MM-DD`. History and explicit dates require the owner. With both, the date narrows the query. Default list and non-owner ID lookup are limited to today. No stored schedule yields an empty list. ID and current reads accept no query. Effective accepts owner-only `at`.

Stored versions expose `id`, `tenant_id`, `office_start`, `office_end`, `working_days`, `grace_minutes`, `timezone`, date interval, creation and reset metadata. Non-owners lose creator fields. Current returns a policy with `source`, `configured` and `schedule_enforced`. Effective wraps it in `{source, configured, effectiveAt, policy}` with a business date.

[Reset](../technical/business-rules.md#reset-options) targets the current schedule, keeps today intact and returns the resolution for tomorrow. The result can already be another scheduled version. The [working calendar](../technical/business-rules.md#working-calendar) also uses holidays.

[Router](../../../services/api/src/modules/organization-policies/presentation/routers/calendarRouter.js) · [Controller](../../../services/api/src/modules/organization-policies/presentation/controllers/CalendarController.js) · [Operations](../../../services/api/src/modules/organization-policies/application/usecases/calendar/)
