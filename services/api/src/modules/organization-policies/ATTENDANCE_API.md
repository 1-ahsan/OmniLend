# Attendance defaults and holidays

[Policy index](../../../../../docs/organization-policies/README.md) · [Route reference](../../../../../docs/organization-policies/api/attendance-policies.md) · [Holidays](../../../../../docs/organization-policies/api/holidays.md)

Use JSON and an authenticated Bearer token under `/api/organization-policies`. The session supplies tenant and actor. Owners, managers and data operators with the appropriate view permission can read operational data. Writes require an owner and the matching manage permission. Success responses contain success and data. POST returns 201 and other successful requests return 200.

## Attendance

Base path `/api/organization-policies/attendance-policies`. Reads require `attendance-policy:view` and writes require `attendance-policy:manage`.

| Method and path | Contract |
| --- | --- |
| GET /effective | Current effective result. Owners can pass at=YYYY-MM-DD for a historical or future business date. |
| GET /current | The effective policy directly in data. Without configuration this now returns 200 with the system object instead of 404. |
| GET / | Configured rows only, with items, page and limit. Current by default. Owners may specify at or history=true. |
| GET /:id | Stored version by UUID. Non-owners see only currently effective versions. |
| POST / | Create a version using the configuration below. Returns the stored row. |
| PUT /:id | Publish a later version against the open version. Same fields as POST. Omitted timezone inherits the prior timezone. |
| PATCH /:id/reset | Reset the current configured version from the next business date. |

Example GET /effective?at=2030-07-01 without applicable configuration

```json
{
  "success": true,
  "data": {
    "effectiveAt": "2030-07-01",
    "source": "system",
    "configured": false,
    "policy": {
      "id": null,
      "source": "system",
      "configured": false,
      "timezone": "Asia/Karachi",
      "office_start": null,
      "office_end": null,
      "working_days": null,
      "grace_minutes": null,
      "schedule_enforced": false
    }
  }
}
```

A configured version has source tenant, configured true, schedule_enforced true, a UUID, timezone, hours, ISO working days, grace minutes and effective dates. Effective intervals include the start and exclude the end. Non-owners do not receive creator IDs.

Example POST or PUT

```json
{
  "officeStart": "09:00",
  "officeEnd": "17:00",
  "workingDays": [1,2,3,4,5],
  "timezone": "Asia/Karachi",
  "graceMinutes": 15,
  "effectiveFrom": "2030-07-01"
}
```

Use same-day HH:MM hours, unique ISO weekdays (Monday 1 through Sunday 7), and nonnegative integer grace minutes that end before closing. Use a supported IANA timezone or UTC. New configurations default to Asia/Karachi. Creation compares the start with today in the incoming zone. Updates must begin after the current business date, the incoming local date and the previous start. Overlaps are refused.

## Reset

Example PATCH /:id/reset body

```json
{"scheduled":"preserve","reason":"Return to the system schedule"}
```

Both fields are optional. The reason must contain nonblank text of at most 500 characters. The default preserve keeps later versions, including any starting on the reset date. Explicit cancel cancels future versions for this tenant only. Cancelled versions remain in history with cancelled_at, original_effective_to and an empty effective interval. Existing holidays are independent.

The response follows GET /effective for the **next tenant calendar date**, including weekends and holidays, with data.changed and data.cancelledPolicyIds. Today's policy continues until the boundary. A preserved successor starting tomorrow takes precedence over the system fallback. A later POST can fill a gap until the next preserved start. Same-mode retries return changed false and an empty cancellation list without duplicate events. A conflicting retry or unsafe boundary returns 409. Reset, important audit and notifications commit together.

## Business dates and frontend behavior

- Display the system policy as unenforced. Null hours, days and grace are intentional. Do not treat them as zero or require setup. Use POST for new configuration and only use stored IDs for PUT or reset.
- Without enforcement, non-holidays are available for business, holiday flags still apply, opening, closing and cutoff are null, and the arrival helper returns null. There is no automatic late, absence or penalty decision. No attendance tracking or payroll operation is introduced.
- With enforcement, working days exclude holidays. Arrivals through the grace cutoff are present, later arrivals are late. Closed days reject classification. An invalid cutoff across a timezone change returns 409.
- Resolve dates at midnight in the incoming timezone using PostgreSQL timezone rules. A gap after expiry returns to Asia/Karachi. Cancelled versions do not supply timezone transitions. A reset is rejected if the incoming date has already begun.
- New transfer schedules and date-only salary inputs use the applicable local midnight. Existing transfer deadlines and salary timestamps stay fixed. Bonus applicability uses tenant business dates. Refresh current, effective and history views after writes. Show the reset effective date separately from today's schedule.

## Holidays

Base path `/api/organization-policies/holidays`. Reads require `holiday:view` and writes require `holiday:manage`. There are no built-in holiday records.

| Method and path | Contract |
| --- | --- |
| GET / | Optional from, to, page, limit. Owners can include past entries and request includeCancelled=true. |
| GET /:id | One holiday. Non-owners see only current or future uncancelled holidays. |
| POST / | Example body `{"holidayDate":"2030-07-01","name":"Founding day"}`. Optional description. |
| PATCH /:id/cancel | Example body `{"cancellationReason":"Changed date"}`. Today or future dates only. History is retained. |

Errors include message. Expect 400 for invalid input, 401 for authentication failure, 403 for denied permissions, 404 for unavailable records, 409 for conflicts and 500 for unexpected failures.

Deploy migration 030 after 029 before using these routes or the transfer worker. Downgrade refuses to discard reset or cancellation history.
