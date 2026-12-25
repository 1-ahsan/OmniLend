# Database design

Read [PostgreSQL migrations](../../../services/database/migrations/) in order. The following is a logical relationship map and selected column dictionary through 042. Existing tenant, user, branch, product and financial tables predate this range.

## Relationships

| Parent               | Children                                                                     | Relationship                                                                        |
| -------------------- | ---------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| vendors              | purchases, vendor_payments, vendor_ledger_entries                            | One vendor has many transactions across branches.                                   |
| purchases            | purchase_items, purchase_returns, purchase_corrections                       | Each return references one purchase.                                                |
| purchase_items       | purchase_item_units, inventory_units                                         | Planned units precede physical receipt. Each received unit keeps its purchase line. |
| inventory_units      | inventory_unit_identifiers, inventory_movements                              | One serial, optional IMEIs and a movement trail.                                    |
| vendor_payments      | vendor_payment_allocations                                                   | Payments and purchases are many-to-many through allocations.                        |
| purchase_returns     | purchase_return_units, purchase_return_events                                | Versioned selections and decisions retain history.                                  |
| stock_transfers      | stock_transfer_items, stock_transfer_events, stock_transfer_receipt_attempts | Requested lines, transitions and inspections share one transfer.                    |
| stock_transfer_items | stock_transfer_units                                                         | Selected physical units fulfill a line.                                             |

## Tables and integrity

Tenant-scoped UUIDs identify resources. Composite keys include tenant_id and, where required, branch_id and vendor_id. Document version is an integer used for optimistic concurrency. Event timestamps use timestamptz.

| Migration | Stored data                                                                                                                                                                                                                                                                    | Enforcement and lookup                                                                                                                                                            |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 032       | vendors.vendor_code, is_active and contact fields. vendor_code_counters tracks numbering.                                                                                                                                                                                      | vendor_identity protects vendor identity.                                                                                                                                         |
| 033–034   | inventory_units tracks product_id, branch_id, purchase_item_id and status. inventory_unit_identifiers stores identifier_type and identifier_value as text. inventory_movements records status and location changes.                                                            | Unique tenant, type and normalized value. inventory_one_serial and deferred require_serial enforce one serial. inventory_stock supports branch/product/status queries.            |
| 035–036   | purchases adds reference_number and version. purchase_counters, purchase_item_units and purchase_item_unit_identifiers support entry. purchase_corrections stores snapshots.                                                                                                   | purchase_queue indexes tenant, branch, status and creation time. Partial unique purchase_reservation protects pending identifiers.                                                |
| 037–040   | vendor_payments.amount is numeric(14,2). vendor_payment_counters supports references. vendor_payment_allocation_requests holds proposed splits. vendor_payment_allocations and vendor_ledger_entries record postings. vendor_payment_corrections stores jsonb snapshots.       | Deferred checks enforce balanced posting. effective_vendor_allocations, vendor_purchase_balances and vendor_payment_balances expose current amounts. 040 reconciles earlier data. |
| 041       | purchase_return_counters, purchase_returns.total_amount and purchase_return_units.unit_cost (both amounts numeric(14,2)), purchase_return_unit_claims and purchase_return_events.                                                                                              | selection_version identifies the chosen set. Claims protect individual units. return_queue and return_purchase support review.                                                    |
| 042       | stock_transfers stores source_branch_id, destination_branch_id, status and transfer_number. stock_transfer_items stores requested_quantity. stock_transfer_units binds inventory. Events, receipt attempts and stock_transfer_idempotency retain decisions and replay results. | Distinct branches, transition trigger, transfer_source and transfer_destination indexes. Partial unique transfer_active prevents overlapping reservations or dispatches.          |

## Derived quantities

branch_inventory.quantity is the sellable count per branch and product. Receipt, claim and transfer triggers maintain it. The current branch can change while inventory_units.origin_branch_id preserves provenance. Movement uniqueness includes the transfer reference for repeated transfers of the same unit. Keep original postings and use reversal rows when correcting financial history.
