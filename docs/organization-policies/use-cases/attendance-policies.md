# Attendance schedules — reconstructed use cases

[Design map](../README.md#design-map) · [Actors](../diagrams/use-case/attendance-policies.drawio) · [System sequences](../diagrams/system-sequence/attendance-policies.drawio) · [Activities](../diagrams/activity/attendance-policies.drawio) · [States](../diagrams/state-machine/attendance-policies.drawio)

## Business rules

[Common conditions](../README.md#business-boundary) and [time rules](../README.md#shared-time-rules) apply to every scenario.

Without a schedule, Asia/Karachi supplies the calendar and arrival classification is disabled. With a schedule, selected ISO weekdays excluding live holidays are working days. Arrival through opening plus grace is on time. Later arrival is late. [Employee transfers](../../organization-management/use-cases/employee-transfers.md) use next calendar midnight, even on holidays. A later schedule edit leaves an existing deadline intact.

Choose at least one distinct working weekday. Opening must precede closing on the same day. Grace starts at opening and must end before closing. For a 09:00 opening with ten minutes of grace, 09:10 is on time and 09:11 is late on a working day. A clock transition that moves the cutoff to closing or later prevents classification.

## Operation traceability

[Technical reference](https://github.com/1-ahsan/OmniLend/blob/development-v2/docs/organization-policies/api/attendance-policies.md) · Base `/api/organization-policies/attendance-policies`

| Operation relative to base | Scenario |
| --- | --- |
| `GET /` | [BE-OP4-01](#be-op4-01) |
| `GET /current` | [BE-OP4-01](#be-op4-01) |
| `GET /:id` | [BE-OP4-01](#be-op4-01) |
| `GET /effective` | [BE-OP4-01](#be-op4-01) |
| `POST /` | [BE-OP4-02](#be-op4-02) |
| `PUT /:id` | [BE-OP4-02](#be-op4-02) |
| `PATCH /:id/reset` | [BE-OP4-03](#be-op4-03) |

<a id="be-op4-01"></a>

## BE-OP4-01 · Identify the working schedule

**Actor** Tenant owner or Manager or Data operator

**Precondition** A reader needs the business calendar.

**Main flow**

1. **Initiator** — Ask for the current schedule.
2. **OmniLend** — Resolve business date, timezone and coverage.
3. **OmniLend** — Show the schedule or unenforced fallback.

**Alternatives** Browse stored schedules or select a version. Owners can inspect history and resolve another date. An empty list can coexist with the fallback.

**Exceptions** Staff cannot inspect past or future versions outside current access.

**Postcondition** The reader knows the schedule. No attendance entry is created.

<a id="be-op4-02"></a>

## BE-OP4-02 · Schedule working hours

**Actor** Tenant owner

**Precondition** The owner knows the intended local start day.

**Main flow**

1. **Initiator** — Submit hours, zone, weekdays, grace and date.
2. **OmniLend** — Check same-day hours, local date and coverage.
3. **OmniLend** — Confirm the working schedule and start.

**Alternatives** A first schedule may begin today in its incoming zone. A replacement must follow both local and current business days and the open predecessor start.

**Exceptions** Reject duplicate weekdays, overnight hours, grace reaching closing, invalid zones or overlap.

**Postcondition** The schedule governs eligible dates from its start.

<a id="be-op4-03"></a>

## BE-OP4-03 · Return to the fallback calendar

**Actor** Tenant owner

**Precondition** A schedule covers today.

**Main flow**

1. **Initiator** — Choose whether to retain future schedules.
2. **OmniLend** — Check tomorrow against the incoming timezone.
3. **OmniLend** — Confirm the end date and next calendar.

**Alternatives** Preserve scheduled coverage or cancel it. If none applies the fallback resumes.

**Exceptions** If the incoming zone has reached the reset day the change is refused.

**Postcondition** Today remains covered and the next calendar starts tomorrow.
