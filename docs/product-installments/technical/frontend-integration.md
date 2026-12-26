# Frontend integration

[HTTP contract](../README.md#http-contract) · [Role matrix](authorization-rbac.md) · [Review limits](../implementation-issues.md)

## IMS product directory

[Product service](../../../apps/ims_web/src/features/product/services/productService.js) uses the singular path and sends page and limit 20. The directory expects an array and top-level pagination. [Delete handling](../../../apps/ims_web/src/features/product/pages/ProductListPage.jsx#L42) distinguishes removal and deactivation. Refresh the current filter and adjust an emptied page. An inactive entry may still be returned by an unfiltered list.

[Product form](../../../apps/ims_web/src/features/product/pages/AddProductPage.jsx#L129) uses key/value pairs. It checks duplicate keys, preserves unchanged typed attribute values and sends edited values as text. Replacing the object can remove omitted keys. Preserve unrelated attributes during editing. No category picker or pricing contract is implied by the attribute editor.

## Terms and decisions

- [Plan form](../../../apps/ims_web/src/features/product/components/InstallmentPlanForm.jsx) and [amount parser](../../../apps/ims_web/src/features/product/utils/planAmounts.js) send decimal strings padded to two places and an integer count. Keep the distinction between blank and zero. Display terms independently. No down payment or payoff amount comes back.
- [Plan service](../../../apps/ims_web/src/features/product/services/installmentPlanService.js) and [access checks](../../../apps/ims_web/src/features/product/utils/planAccess.js) are branch-oriented. The IMS adds product and plan view prerequisites to several actions. Do not infer owner UI coverage from the owner API grants. No matching direct owner-portal service was located in the reviewed source.
- [Product plans](../../../apps/ims_web/src/features/product/components/InstallmentPlans.jsx#L175) reload details for editing and refresh the queue and product list of plans after updates. Show the copy message on `copiedFrom`. Treat the new ID as pending. Do not overwrite the source or assume that the editor can approve the copy automatically.
- [Approvals](../../../apps/ims_web/src/features/product/pages/PlanApprovalsPage.jsx#L29) use `actionable` according to approval authority. Pass false for reject-only reviewers. Queue paging lives inside `data.pagination`. [Review dialog](../../../apps/ims_web/src/features/product/components/PlanReviewDialog.jsx) sends a decision by ID, with `rejectionReason` for rejection. A local timestamp comparison does not guarantee the displayed version is still current.
- On 403 or 404 refresh authorization and visible records. On 409 reload product status, decision state and usage. Avoid blind resubmission after uncertain failures. No revision field is supported on decisions.

[Sale Draft](module-integration.md#sale-draft-boundary) does not consume this financial configuration. Avoid presenting a plan as a booked receivable or product activation as stock availability.
