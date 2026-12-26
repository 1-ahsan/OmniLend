# Authorization and RBAC

[Product routes](../api/products.md) · [Plan routes](../api/installment-plans.md) · [Product grants](../../../services/database/migrations/053_product_permissions.js) · [Plan grants](../../../services/database/migrations/015_add_installment_plan_permissions.js)

Both routers require authentication and an exact permission. The following table shows seeded grants before service restrictions. There is no platform administrator grant for these resources.

| Permission | OWNER | MANAGER | DATA_OPERATOR |
| --- | --- | --- | --- |
| `product:view` | Yes | Yes | Yes |
| `product:create` | Yes | Yes | Yes |
| `product:update` | Yes | Yes | — |
| `product:delete` | Yes | Yes | — |
| `installment-plan:view` | Yes | Yes | Yes |
| `installment-plan:create` | Yes | Yes | Yes |
| `installment-plan:update` | Yes | Yes | Yes |
| `installment-plan:delete` | Yes | Yes | Yes |
| `installment-plan:approve` | Yes | Yes | — |
| `installment-plan:reject` | Yes | Yes | — |

## Scope after authentication

[Session eligibility](../../../services/api/src/system-foundations/authentication/infrastructure/authenticationContext.js) includes tenant state, account type, employment, login eligibility, branch conditions and due transfers. Product actions rely on the route grant and authenticated tenant. There is no product branch assignment check. A permitted unassigned manager can use the tenant catalogue. A permitted operator can create an initially inactive product. Product grants do not imply plan grants.

[Plan actor resolution](../../../services/api/src/modules/product-installment/infrastructure/repositories/PostgresInstallmentPlanRepository.js#L11) checks active undeleted user, tenant, role and operation grant again. Non-owners need active employment in an active undeleted branch. [Plan access](../../../services/api/src/modules/product-installment/application/services/InstallmentPlanService.js#L134) then applies the following restrictions.

- Owner can inspect and administer every plan in the tenant, subject to permission. Owner lacks access to the manager-only pending queue. Use a product list or plan detail.
- Manager can read approved plans anywhere in the tenant and any status from the assigned branch. Changes and decisions require that origin branch. Creation requires both create and approve, as for owners.
- Data operator has the same plan visibility as an assigned manager. Update and delete require own authorship, same branch and pending or rejected status. Decision actions explicitly exclude operators. Creator identity alone does not confer access after a transfer.
- A foreign tenant or out-of-branch non-approved ID is hidden with 404. An approved plan belonging to another branch or having no origin branch is visible to staff but modification gives 403.
- Queue access requires manager, view and at least one decision grant. Approve access is mandatory with `actionable=true`. Direct decision routes check their specific action. The IMS may additionally require view.

Approval has no distinct-reviewer rule. Manager and owner creation intentionally permits self-approval. The [review register](../implementation-issues.md) distinguishes this behavior from approval of changed terms.
