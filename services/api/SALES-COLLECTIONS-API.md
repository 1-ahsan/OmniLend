# Sales and Collections API

Use the authenticated session's bearer token and JSON under `/api`. Send amounts as decimal strings with up to two fractional digits. Keep returned amounts as strings. Use a fresh UUID in `Idempotency-Key` for each new payment, cash handover and zero-upfront delivery. Retry the same request with its original key after a timeout. Never supply tenant, actor or receiver identity.

## From approval to delivery

1. A Manager posts `{"version":2}` with the current draft version to `POST /sale-drafts/:id/approve`. Read the returned sale ID and `downPaymentDue`.
2. For zero upfront, the Operator sends `POST /sales/:id/deliver` with `{}` before recording any receipts. For a positive upfront amount, proceed directly to payment. Cash sales require the full sale total.
3. The Operator sends `POST /payments` with `{"saleId":"<uuid>","amount":"31.01"}`. HTTP 201 returns the receipt in `data`. A recorded receipt is pending. It does not change the balance or deliver stock.
4. The same Operator sends `POST /payments/:id/confirm` with `{}`. Use the payment ID. The first confirmation must cover the full upfront amount. Confirmation delivers reserved stock when required and allocates any excess to installments in due order. Only financed balances generate installments.
5. Refresh `GET /sales/:id`, `GET /payments/:id` and `GET /payments/balance`. Use server values for `effectiveDownPayment`, `effectiveTotal`, `outstanding`, `hasPendingReceipts`, `deliveredAt`, `lifecycle` and `installments`. A confirmed payment receipt is available from `GET /payments/:id/receipt`.

## Corrections and custody

- The recording Operator can void a recorded payment via `POST /payments/:id/void`. A Manager can reverse an eligible confirmed payment via `POST /payments/:id/reverse`. Both accept `{"reason":"Incorrect receipt"}`. Reversal requires sufficient unreserved Operator cash. Delivered upfront funds cannot be reversed. Reversal may reopen a settled sale while retaining delivery and the original schedule.
- A Manager can cancel an undelivered sale through `POST /sales/:id/cancel` with a reason after clearing pending receipts and before confirmed collection.
- The Operator sends `POST /cash-handovers` with `amount` and `managerId`. The selected Manager posts `countedAmount` to `POST /cash-handovers/:id/decide`. An exact count confirms, a mismatch rejects. The initiating Operator can use `POST /cash-handovers/:id/cancel` with `{}`. Refresh `GET /cash-handovers/balances` for custody and reservations.
- Use `GET /sales`, `GET /payments` and `GET /cash-handovers` for scoped lists. Detail and write responses wrap the result in `data`. Read access depends on role and branch.

## Recovery

On 409 refresh the affected records before retrying. Check pending receipts, available cash, transfer state and unsettled obligations. Resolve cash custody and reservations before Operator departure or branch closure. Legacy payments remain historical and cannot fund new allocations. Sales without approved draft terms are unavailable to these posting routes (404). Treat 503 as missing or inconsistent financial evidence. Never infer a zero balance or retry with a new key to bypass an error.
