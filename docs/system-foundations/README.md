# OmniLend — System foundations

Backend checkpoint `d7e8173` through migration 054. Start with [frontend integration](technical/frontend-integration.md) for session handling. The route counts describe this guide's scope. The nine account operations belong to other mounted modules.

## Architecture and ownership

OmniLend uses Modular Architecture and runs as a Modular Monolith. Business modules apply Clean Architecture principles internally, with wiring that varies by module. The API and the employee transfer worker run as separate processes.

System Foundations owns authentication, authorization and user account operations. The API mounts authentication at `/api/auth`. Tenant, manager and employee routes expose account lifecycle operations.

## Guide index

| Module | HTTP reference | Design scenarios | Operations | Use cases |
| --- | --- | --- | ---: | ---: |
| BE-SF1 | [Authentication](api/authentication.md) | [Sign-in and self-service](https://github.com/1-ahsan/OmniLend/blob/documentation/docs/system-foundations/use-cases/authentication.md) | 4 | 4 |
| BE-SF2 | [Account lifecycle](api/account-lifecycle.md) | [Provision and manage credentials](https://github.com/1-ahsan/OmniLend/blob/documentation/docs/system-foundations/use-cases/account-lifecycle.md) | 9 | 6 |

Manager and operator mutations share three scenarios with different paths and grants. The ten numbered use cases each have a corresponding system sequence page. User provisioning, role lookup and revocation are internal services. There is no generic user or role administration interface.

## Technical references

- [Business rules](technical/business-rules.md) separates account status, employment eligibility, replacement and session validity.
- [Authorization and RBAC](technical/authorization-rbac.md) maps stored grants to route and resource checks.
- [Database design](technical/database-design.md) identifies keys, indexes and invalidation triggers.
- [Module integration](technical/module-integration.md) traces transactions, security events, failure boundaries and regression definitions.

## System design

Actors, system sequences, states and activities describe the conceptual design on `documentation`. The ERD and internal sequences describe the implementation on `development-v2`. Use the page tabs in Draw.io to browse multi-page diagrams.

| Area | SD-1 Use cases | SD-2 System sequences | SD-3 ERD | SD-4 States | SD-5 Activities |
| --- | --- | --- | --- | --- | --- |
| Authentication | [Actors](https://github.com/1-ahsan/OmniLend/blob/documentation/docs/system-foundations/diagrams/use-case/authentication.drawio) | [4 pages](https://github.com/1-ahsan/OmniLend/blob/documentation/docs/system-foundations/diagrams/system-sequence/authentication.drawio) | [Accounts and grants](diagrams/entity-relationship/accounts-rbac.drawio) | — | [Login](https://github.com/1-ahsan/OmniLend/blob/documentation/docs/system-foundations/diagrams/activity/authentication.drawio) |
| Account lifecycle | [Issuers](https://github.com/1-ahsan/OmniLend/blob/documentation/docs/system-foundations/diagrams/use-case/account-lifecycle.drawio) | [6 pages](https://github.com/1-ahsan/OmniLend/blob/documentation/docs/system-foundations/diagrams/system-sequence/account-lifecycle.drawio) | Shared | [3 pages](https://github.com/1-ahsan/OmniLend/blob/documentation/docs/system-foundations/diagrams/state-machine/account-lifecycle.drawio) | [Reset](https://github.com/1-ahsan/OmniLend/blob/documentation/docs/system-foundations/diagrams/activity/account-lifecycle.drawio) |
| Authorization | — | — | Shared | — | [Protected request](https://github.com/1-ahsan/OmniLend/blob/documentation/docs/system-foundations/diagrams/activity/authorization.drawio) |

[Technical sequences](diagrams/sequence/session-authorization.drawio) cover persisted sessions, endpoint permissions and password transactions.

Source baseline comes from the [mounted API](../../services/api/src/app.js), [migration history](../../services/database/migrations/) and [regression definitions](../../services/api/test/). Deployment state is environment-specific.
