# Holidays — HTTP API

[Policy index](../README.md) · [Common contract and errors](../README.md#http-contract) · [Role matrix](../technical/authorization-rbac.md) · [Rules](../technical/business-rules.md)

Base path `/api/organization-policies/holidays`. Each path below is relative to this base. The final column describes `data`.

| Method and path | Permission | Input and result |
| --- | --- | --- |
| `GET /` | `holiday:view` | Page for an inclusive date range |
| `GET /:id` | `holiday:view` | Visible holiday |
| `POST /` | `holiday:manage` | Name, date and optional description → stored holiday |
| `PATCH /:id/cancel` | `holiday:manage` | Cancellation reason → cancelled holiday |

## Example POST

```json
{
  "name": "Office closure",
  "holidayDate": "2030-03-15"
}
```

## Dates and actions

List filters are `from`, `to` (inclusive calendar dates) and `includeCancelled=true|false`. Results sort by date then ID. Owners can inspect the past and opt into cancelled entries. Managers and operators see live holidays from today onward. An earlier lower bound is clamped to today. Non-owner cancellation history requests give 403. Detail accepts no query and hides cancelled or past entries from non-owners.

POST requires `name` (up to 120 characters) and `holidayDate`. Optional `description` is null or text up to 500 characters. PATCH requires `cancellationReason` up to 500 characters. Supplied text must be nonblank, NUL-free and is trimmed after length checks. Both actions permit today. A reversed query range gives 400. Past changes, duplicate live dates and repeat cancellation give 409. Cancel first to declare a replacement on the same day.

## Result

Rows include `id`, `tenant_id`, `holiday_date`, `name`, `description`, `created_at` and `cancelled_at`. Owner results also include `created_by`, `cancelled_by` and `cancellation_reason`. There is no holiday editing or deletion operation. Holidays affect [working-day decisions](../technical/business-rules.md#working-calendar) even when attendance is unconfigured.

[Router](../../../services/api/src/modules/organization-policies/presentation/routers/calendarRouter.js) · [Controller](../../../services/api/src/modules/organization-policies/presentation/controllers/CalendarController.js) · [Operations](../../../services/api/src/modules/organization-policies/application/usecases/calendar/)
