# Dashboard API

GET /api/dashboard with the existing Bearer access token. No parameters. Scope comes from the current session. Query parameters cannot override it. The response is a flat JSON object with Cache-Control no-store. There is no data wrapper.

Every successful response has businessDate (YYYY-MM-DD in Asia/Karachi) and asOf (UTC ISO timestamp). All sections use the same repeatable-read, read-only snapshot. Hide absent sections. Zero means an authorized metric has no activity. Monetary fields are fixed two-place decimal strings. Counts and quantities are integers.

## Fields by permission

| Section | Fields | Visibility |
|---|---|---|
| sales | todayCount, todayAmount | sale:view. Operator gets branch count only |
| collections | todayAmount | payment:view |
| receivables | outstandingAmount, overdueAmount, overdueCount | sale:view, Owner and Manager |
| cashCustody | operatorAmount, availableAmount, managerAmount | cash_handover:view. Operator never gets managerAmount |
| handovers | pendingCount, pendingAmount | cash_handover:view |
| inventory | availableQuantity, inStockProductCount | inventory:view, Owner and Manager |
| drafts | openCount | sale_draft:view, Manager and Operator |
| recovery | Array of employeeId, activeSalesCount, overdueCount, overdueAmount | Manager with sale:view and employee:view |
| branches | Array of branchId, branchName, sales, collections, receivables and permitted cashCustody and handovers | Owner with branch:view, sale:view and payment:view |

Owners receive tenant totals and eligible comparisons across nondeleted branches. Managers receive assigned branch data. Operators receive branch sales counts and open drafts across creators, plus only their personal collections, custody and pending handovers. Super Admin uses GET /api/tenant/overview unchanged. Existing approval queues and branch overview remain separate.

## Metric definitions

Today spans local midnight inclusive to next midnight exclusive, limited to the snapshot. Sales sum the full approved selling price once per draft-backed approved or completed contract by sale date. Cancelled sales are excluded. Collections sum confirmed customer receipts once by confirmation time, including upfront cash and installment splits. Recording, voiding, reversal and cash transfers contribute no collections. A reversal removes the original credit.

Outstanding sums positive remaining scheduled installments on delivered approved installment sales after confirmed installment allocations. Exclude cancelled lines and upfront amounts. Overdue uses due dates strictly before businessDate. Recovery shows only latest non-null assignments on open approved installment sales. Unassigned sales can contribute to branch arrears without appearing in agent totals.

Operator custody equals confirmed receipts less confirmed transfers. Available further deducts pending reservations. Manager custody is confirmed transfers. Pending handovers include both initiation directions. Inventory sums available quantities and counts distinct products with positive stock. Open drafts are unconsumed drafts, including incomplete ones.

401 indicates authentication failure or stale session. 403 indicates unsupported role or no permitted sections. Treat failed reads as unavailable. Do not substitute zeros.

A 503 indicates a required financial section was unavailable. Unexpected server errors return 500. Error bodies contain a message. Authentication rejection can also include success set to false. Check the HTTP status before reading dashboard fields.
