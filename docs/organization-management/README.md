# OmniLend — Organization management

Technical reference for `development-v2` at `b02ca17`, through migration 056. The platform administrator manages organizations through nine HTTP operations protected by eight permissions. Tenant owners manage branches through seven operations protected by four permissions.

**Deletion requirements evolution.** [Layer 1 FR2](https://github.com/1-ahsan/OmniLend/blob/documentation/docs/requirements/User%20Level%20Requirements%20Layer-1.pdf) specifies permanent deletion. The December implementation soft-deletes suspended tenants, revokes sessions and retains records and reserved identifiers. This divergence does not amend the academic requirement.

[Conceptual designs and scenario index](https://github.com/1-ahsan/OmniLend/blob/documentation/docs/organization-management/README.md) · [Open findings](implementation-issues.md)

## Technical architecture

[Role grants and all 43 endpoints](technical/authorization-rbac.md) · [Physical relationships](technical/database-design.md#physical-relationship-map) · [Transaction and lock order](technical/module-integration.md#transaction-and-lock-ordering) · [Transfer concurrency](technical/employee-transfers.md#competing-operations)

The following editable diagrams use uncompressed diagrams.net XML. ERDs show selected physical keys through migration 056. Sequences trace implementation order and conditional paths.

| Physical ERD | Technical sequence |
| --- | --- |
| [OM-01 Organization overview](diagrams/entity-relationship/organization-management-overview.drawio) | [OM-01 Tenant registration and owner provisioning](diagrams/sequence/tenant-registration.drawio) |
| [OM-02 Tenants, branches and payments](diagrams/entity-relationship/tenants-branches-payments.drawio) | [OM-02 Branch lifecycle](diagrams/sequence/branch-lifecycle.drawio) |
| [OM-03 Employees and user accounts](diagrams/entity-relationship/employees-user-accounts.drawio) | [OM-03 Manager and Employee coordination](diagrams/sequence/manager-employee-coordination.drawio) |
| [OM-04 Employee histories and transfers](diagrams/entity-relationship/employee-histories-transfers.drawio) | [OM-04 Employee and account lifecycle](diagrams/sequence/employee-account-lifecycle.drawio) |
| — | [OM-05 Scheduled transfer processing](diagrams/sequence/scheduled-employee-transfer.drawio) |

| Task | Reference |
| --- | --- |
| Register staff, edit profiles and manage employment | [Employee HTTP API](api/employees.md) · [Lifecycle and pay](technical/business-rules.md#employee-lifecycle-and-pay) · [History](technical/database-design.md#employee-records-and-history) |
| Schedule or investigate staff moves | [Transfer worker](technical/employee-transfers.md) · [Transactions and audit](technical/module-integration.md#employee-access-and-audit) · [Owner portal](technical/frontend-integration.md#owner-portal-employees) |
| Review open findings by severity and evidence | [Implementation issues](implementation-issues.md) |
| Call a tenant endpoint or handle an error | [Tenant HTTP API](api/tenants.md) |
| Create, retrieve, edit or close branches | [Branch HTTP API](api/branches.md) |
| Check branch capacity and closure dependencies | [Branch rules](technical/business-rules.md#branch-capacity-and-identity) · [Cleanup and audit](technical/module-integration.md#branch-closure-and-audit) · [Storage](technical/database-design.md#branch-storage-and-integrity) |
| Check profile fields, packages and lifecycle rules | [Business rules](technical/business-rules.md) |
| Prepare an upgrade or investigate a duplicate | [Database design and deployment](technical/database-design.md) |
| Trace a write, audit event or lock | [Module integration](technical/module-integration.md) |
| Integrate registration, deletion and safe payment retries | [Frontend integration](technical/frontend-integration.md) |

The [API mount](../../services/api/src/app.js), [tenant module](../../services/api/src/modules/organization-management/tenant/index.js) and [PostgreSQL migrations](../../services/database/migrations/) define this checkpoint. Deployment state and assigned permissions must be verified per environment. See also [System foundations](../system-foundations/README.md) and [Shared services](../shared-services/README.md).

## Branch implementation issues

[Branch findings OM-B01–03](implementation-issues.md#branch-management)

## Manager Management

The [manager HTTP API](api/managers.md) covers seven owner operations with six manager grants and five additional employee grants for writes. See [account lifecycle](../system-foundations/api/account-lifecycle.md) for credential handling.

| Task | Reference |
| --- | --- |
| Check assignment, capacity and employment | [Manager rules](technical/business-rules.md#manager-employment-and-assignment) |
| Trace provisioning and transfers | [Storage](technical/database-design.md#manager-storage-and-integrity) · [Transactions and audit](technical/module-integration.md#manager-writes-and-audit) |
| Integrate manager screens | [Owner portal](technical/frontend-integration.md#owner-portal-managers) |

## Manager implementation issues

[Manager findings OM-M01–03](implementation-issues.md#manager-management)
