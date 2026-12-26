# Pricing and calculation boundaries

[Plan HTTP contract](../api/installment-plans.md) · [Plan validator](../../../services/api/src/modules/product-installment/domain/entities/InstallmentPlan.js) · [Financial storage](database-design.md)

## Accepted terms

| Request value | Rule | Stored type |
| --- | --- | --- |
| `baseAmount` | Positive, from 0.01 through 9999999999.99 | `numeric(12,2)` |
| `monthlyInstallment` | Same independent limits | `numeric(12,2)` |
| `noOfInstallments` | JSON integer from 1 through 2147483647 | `integer` |

For money, the service checks the string representation for one to ten digits and an optional decimal point followed by one or two digits. It checks positivity, converts through JavaScript Number and formats with `toFixed(2)`. Send decimal strings. Leading zeros count toward the whole-digit length. A string such as `"19.9"` becomes `"19.90"`. Strings `"0"`, `"-1"`, `"19.999"`, `"1e2"` and `" 19"` fail. Count as a string fails. A JSON number may already have lost its original spelling or precision before validation.

## What the figures establish

For the example base 24000.00, monthly amount 2100.50 and count 12, the monthly entries alone would sum to 25206.00 (210050 cents × 12). This is illustrative arithmetic. The module does not compute or return that sum. It accepts the three inputs independently. There is no defined comparison with the base, minimum deposit, derived markup, duration cap below the integer limit, interest formula, rounding allocation or final-payment adjustment.

There is no supported `downPayment` field. Supplying one with otherwise valid terms silently omits it. Do not infer whether the base represents a deposit, financed principal or cash price. Approval does not settle that business decision. No amounts are posted by these routes.

## Other financial records

[Initial financial schema](../../../services/database/migrations/001_create_initial.js#L273) stores sale line unit price independently and generates subtotal as quantity × unit price. Sale installments belong to a sale and carry a positive amount, number and due date. Neither a plan nor an approval generates these rows. A purchase line uses unit cost, not plan amounts.

A referenced plan is protected from in-place term edits through the service. Historical product names can still change. An eventual sale workflow needs explicit pricing, deposit, rounding, approved-version and snapshot rules. These are open design requirements. See [integration limits](module-integration.md#sale-draft-boundary).
