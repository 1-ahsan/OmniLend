# Holidays — reconstructed use cases

[Design map](../README.md#design-map) · [Actors](../diagrams/use-case/holidays.drawio) · [System sequences](../diagrams/system-sequence/holidays.drawio) · [Activities](../diagrams/activity/holidays.drawio) · [States](../diagrams/state-machine/holidays.drawio)

## Business rules

[Common conditions](../README.md#business-boundary) and [time rules](../README.md#shared-time-rules) apply to every scenario.

Holidays apply organization-wide by calendar date. A live holiday prevents a working day even without an enforced schedule. Without a schedule there is still no arrival classification. A holiday does not postpone a scheduled transfer. See [attendance](attendance-policies.md).

A cancellation retains the original name, date and explanation. A replacement is a separate declaration. Neither changing the weekly schedule nor cancelling a holiday guarantees that the date becomes a working day.

## Operation traceability

[Technical reference](https://github.com/1-ahsan/OmniLend/blob/development-v2/docs/organization-policies/api/holidays.md) · Base `/api/organization-policies/holidays`

| Operation relative to base | Scenario |
| --- | --- |
| `GET /` | [BE-OP5-01](#be-op5-01) |
| `GET /:id` | [BE-OP5-01](#be-op5-01) |
| `POST /` | [BE-OP5-02](#be-op5-02) |
| `PATCH /:id/cancel` | [BE-OP5-03](#be-op5-03) |

<a id="be-op5-01"></a>

## BE-OP5-01 · Check holiday coverage

**Actor** Tenant owner or Manager or Data operator

**Precondition** The reader needs to plan business dates.

**Main flow**

1. **Initiator** — Request holidays for a date range.
2. **OmniLend** — Filter by date and permitted history.
3. **OmniLend** — Show visible holidays and selected details.

**Alternatives** Owners may include past and cancelled entries. Staff see live entries from today onward.

**Exceptions** A reversed range is invalid and cancelled history is restricted.

**Postcondition** The reader can identify exceptions to working days.

<a id="be-op5-02"></a>

## BE-OP5-02 · Declare a holiday

**Actor** Tenant owner

**Precondition** Today or a future business date is chosen.

**Main flow**

1. **Initiator** — Provide the name, date and optional description.
2. **OmniLend** — Check the date and existing live declarations.
3. **OmniLend** — Confirm the holiday.

**Alternatives** After cancellation a replacement may use the same date.

**Exceptions** A past date or duplicate live declaration is refused.

**Postcondition** The date is excluded from working days.

<a id="be-op5-03"></a>

## BE-OP5-03 · Cancel a holiday

**Actor** Tenant owner

**Precondition** A live holiday exists today or later.

**Main flow**

1. **Initiator** — Select the declaration and explain cancellation.
2. **OmniLend** — Check that the holiday is still cancellable.
3. **OmniLend** — Confirm cancellation and retain the reason.

**Alternatives** Declare a new holiday separately to correct the details.

**Exceptions** A blank reason, past date or repeated cancellation is refused.

**Postcondition** The date follows ordinary calendar rules unless declared again.
