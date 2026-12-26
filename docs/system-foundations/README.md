# OmniLend — System foundations

Backend checkpoint `d7e8173` through migration 054. Start with [frontend integration](technical/frontend-integration.md) for session handling. The route counts describe this guide's scope. The nine account operations belong to other mounted modules.

## Architecture and ownership

OmniLend uses Modular Architecture and runs as a Modular Monolith. Business modules apply Clean Architecture principles internally, with wiring that varies by module. The API and the employee transfer worker run as separate processes.

System Foundations owns authentication, authorization and user account operations. The API mounts authentication at `/api/auth`. Tenant, manager and employee routes expose account lifecycle operations.

## Guide index

| Module | HTTP reference | Scenarios | Operations | Use cases |
| --- | --- | --- | ---: | ---: |
| BE-SF1 | [Authentication](api/authentication.md) | [Sign-in and self-service](use-cases/authentication.md) | 4 | 4 |
| BE-SF2 | [Account lifecycle](api/account-lifecycle.md) | [Provision and manage credentials](use-cases/account-lifecycle.md) | 9 | 6 |

Manager and operator mutations share three scenarios with different paths and grants. The ten numbered use cases each have a corresponding system sequence page. User provisioning, role lookup and revocation are internal services. There is no generic user or role administration interface.

## Technical references

- [Business rules](technical/business-rules.md) separates account status, employment eligibility, replacement and session validity.
- [Authorization and RBAC](technical/authorization-rbac.md) maps stored grants to route and resource checks.
- [Database design](technical/database-design.md) identifies keys, indexes and invalidation triggers.
- [Module integration](technical/module-integration.md) traces transactions, security events, failure boundaries and regression definitions.

## System design

Open the ten uncompressed Draw.io sources in Draw.io Desktop. Use page tabs to browse all 22 pages. External sequences show actor exchanges. Internal sequences show the implementation behind the HTTP boundary.

| Area | SD-1 Use cases | SD-2 System sequences | SD-3 ERD | SD-4 States | SD-5 Activities |
| --- | --- | --- | --- | --- | --- |
| Authentication | [Actors](diagrams/use-case/authentication.drawio) | [4 pages](diagrams/system-sequence/authentication.drawio) | [Accounts and grants](diagrams/entity-relationship/accounts-rbac.drawio) | — | [Login](diagrams/activity/authentication.drawio) |
| Account lifecycle | [Issuers](diagrams/use-case/account-lifecycle.drawio) | [6 pages](diagrams/system-sequence/account-lifecycle.drawio) | Shared | [3 pages](diagrams/state-machine/account-lifecycle.drawio) | [Reset](diagrams/activity/account-lifecycle.drawio) |
| Authorization | — | — | Shared | — | [Protected request](diagrams/activity/authorization.drawio) |

[Technical sequences](diagrams/sequence/session-authorization.drawio) cover persisted sessions, endpoint permissions and password transactions.

Source baseline comes from the [mounted API](../../services/api/src/app.js), [migration history](../../services/database/migrations/) and [regression definitions](../../services/api/test/). Deployment state is environment-specific.
