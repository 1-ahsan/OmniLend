# Product and installment implementation issues

[Module index](README.md) · [Transactions](technical/module-integration.md) · [Calculations](technical/calculation-rules.md)

Review baseline `b02ca17`. Source inspection and isolated JavaScript checks used no database. Confirmed findings describe the observed behavior. Storage outcomes and simultaneous transactions remain untested in this review. Recommendations require separate approval.

<a id="pi-01"></a>

## PI-01 · High · Confirmed stale decision gap

[IMS selection](../../apps/ims_web/src/features/product/pages/PlanApprovalsPage.jsx#L37) compares cached timestamps. [Submission](../../apps/ims_web/src/features/product/components/PlanReviewDialog.jsx#L8) sends no reviewed version. [Replacement and decision](../../services/api/src/modules/product-installment/infrastructure/repositories/PostgresInstallmentPlanRepository.js#L105) leave edited terms pending and condition decisions on pending status only.

A service check with stub repositories changed monthly terms from 2100.50 to 3000.00 and then approved by the same plan ID. Even an extra expected amount was ignored. Serialization prevents simultaneous decisions but cannot bind consent to displayed terms. A reviewer can approve or reject terms they did not see. No sale posting was demonstrated.

Require an expected revision on both decisions and reject stale submissions after locking. Consider the same guard for edits and deletion. Exercise edit-before-approve, edit-before-reject, decision-before-edit and competing decisions with independent clients.

## PI-02 · High · Suspected in-flight authorization risk

[Session validation](../../services/api/src/system-foundations/authentication/infrastructure/repositories/PostgresAuthRepository.js#L28) checks the session version. [Plan actor refresh](../../services/api/src/modules/product-installment/infrastructure/repositories/PostgresInstallmentPlanRepository.js#L12) checks live membership and operation grants but omits that version. [Product update](../../services/api/src/modules/product-installment/application/usecases/product/UpdateProduct.js#L13) locks the eligible tenant and product without rechecking the acting grant. A request already authenticated before a transfer, reset or grant removal might complete with stale authority. A plan creation could inherit the new branch. No cross-tenant read or unauthorized execution was reproduced.

The [branch reassignment trigger](../../services/database/migrations/024_account_lifecycle_security.js#L32) invalidates existing sessions. Compare the separate delegated permission question in [OM-E01](../organization-management/implementation-issues.md#architecture-review), [OP-01](../organization-policies/implementation-issues.md) and [employee actor checks](../../services/api/src/modules/organization-management/employee/infrastructure/repositories/PostgresEmployeeRepository.js#L89). Test paused requests across revocation and reassignment. If confirmed, require fresh session and grant checks in the transaction using a consistent lock order.

## PI-03 · Medium · Confirmed input precision limitation

[Amount conversion](../../services/api/src/modules/product-installment/domain/entities/InstallmentPlan.js#L19) validates the JavaScript value after JSON decoding. The string `"9999999999.9900001"` fails the precision rule but the equivalent JSON number reached the validator as 9999999999.99 and passed in isolation. Subsequent formatting cannot recover the original digits. This is a request precision discrepancy, with no demonstrated miscalculation on valid two-decimal strings.

Prefer canonical decimal strings as used by the IMS. Decide backward compatibility before enforcing an exact representation. Test near the maximum, sub-cent inputs, exponent forms, zero and exact cents.

## PI-04 · Medium · Confirmed schema enforcement gaps

[001](../../services/database/migrations/001_create_initial.js#L135) permits zero amounts while the service requires positive terms. [013](../../services/database/migrations/013_update_productStructure.js#L57) checks allowed status names without requiring consistent decision metadata. It also permits product-to-plan cascade on direct removal, whereas API deletion retains referenced products. Alternate writers could persist invalid terms or discard unused plan history. No existing bad records were inferred.

Align writer invariants and review FK deletion semantics before introducing another writer. Check legacy rows and nullable historical actors before proposing constraints. Test zero amounts, inconsistent approval fields, product deletion and referenced sales separately.

## PI-05 · Medium · Confirmed validation gap, suspected storage failure

[Plan names](../../services/api/src/modules/product-installment/domain/entities/InstallmentPlan.js#L4) and [rejection reasons](../../services/api/src/modules/product-installment/application/usecases/installment-plan/RejectInstallmentPlan.js#L3) passed embedded NUL through isolated checks. [Product text validation](../../services/api/src/modules/product-installment/application/usecases/product/product-validation.js#L11) rejects it. Invalid text can reach the storage layer and produce a generic [server error](../../services/api/src/app.js#L108) instead of 400. The HTTP outcome was not exercised.

Apply consistent Unicode checks before storage and test embedded NUL, unpaired surrogates and multibyte characters on all text paths.

## PI-06 · Low · Confirmed migration naming discrepancy

[013](../../services/database/migrations/013_update_productStructure.js#L94) explicitly names creator and approver FKs. [014](../../services/database/migrations/014_add_product_installment_integrity.js#L37) attempts to drop different names with IF EXISTS, then adds composite constraints. The earlier checks remain redundant on the fresh migration path. This does not remove tenant protection. Verify the actual constraint catalogue in an isolated environment before proposing any cleanup in a new migration.

## PI-07 · Medium · Prospective financial risk

[Sale items](../../services/database/migrations/001_create_initial.js#L279) accept a positive integer quantity and nonnegative unit price of type `numeric(12,2)`. Individually valid values can exceed the generated `numeric(14,2)` subtotal. At 9,999,999,999.99 per unit, 100 units yield 999,999,999,999.00, within the 999,999,999,999.99 limit. At 101 units the subtotal is 1,009,999,999,998.99. The [sale total](../../services/database/migrations/001_create_initial.js#L244) has the same limit and can overflow even when every line fits.

Exact decimal arithmetic confirms the range mismatch. No existing checkout failure was observed. The [current draft](technical/module-integration.md#sale-draft-boundary) carries no sale lines. A future writer could fail during posting. Check each extended price and the aggregate with exact arithmetic before acceptance. Test the maximum, one cent above it, and multiple individually valid lines whose sum exceeds it. Decide explicitly whether to cap quantities or widen storage before enabling larger transactions.

## Commercial Sale Management and Installment Contracts

These are proposed prerequisites for future writers.

1. Bind approval and sale selection to reviewed revisions. Revalidate authority, branch, product availability, stock and applicable plan under transaction locks through commitment. Check competing edits, withdrawals and sales.
2. Define cash price, base, deposit, financed principal, charges, frequency, rounding and residual allocation. Use exact amounts and reconcile the schedule against the agreed balance. Check each [installment](../../services/database/migrations/001_create_initial.js#L299) against its own positive `numeric(12,2)` range as well as PI-07 totals.
3. Preserve accepted terms, item descriptions and monetary breakdown independently of catalogue edits. Coordinate stock, contract, audit and [participation](../organization-policies/technical/module-integration.md#sale-draft-participation) changes atomically. Prevent duplicate posting on retries and double counting during draft conversion.

## Open decisions and coverage

- [Creation](../../services/api/src/modules/product-installment/application/usecases/installment-plan/CreateInstallmentPlan.js#L3) and [copying](../../services/api/src/modules/product-installment/application/usecases/installment-plan/UpdateInstallmentPlan.js#L6) require an active product. [Approval](../../services/api/src/modules/product-installment/application/usecases/installment-plan/ApproveInstallmentPlan.js#L2) and in-place updates do not. A stubbed inactive parent allowed both. Decide whether dormant plans may be maintained before changing this behavior.
- [Owner access and the manager-only queue](../../services/api/src/modules/product-installment/application/services/InstallmentPlanService.js#L31) leave no consolidated owner inbox, including for pending plans with no branch. Owner item access exists. A dedicated owner screen was not found. This is a workflow limitation.
- No defined deposit, pricing relationship, payoff schedule or Sale Draft plan selection exists. Unsupported fields are ignored alongside valid terms. Establish financial requirements before adding any formula or treating the difference between base and monthly totals as a defect.
- Existing [product races](../../services/api/test/product-concurrency.js#L31), [product history tests](../../services/api/test/product-management.test.js#L201) and [queue tests](../../services/api/test/installment-plan-pending.test.js#L111) were inspected. Add independent PostgreSQL tests for plan usage racing deletion, copy rollback on audit failure, cross-branch reads and a stale decision against an edited row. No regression suite was run.
