# Account eligibility and credential rules

## Who can sign in?

Login and every protected request use the eligibility predicate in [PostgresAuthRepository](../../../services/api/src/system-foundations/authentication/infrastructure/repositories/PostgresAuthRepository.js). The user must be active, undeleted and joined to a role. When replacement is required, temporary_password_expires_at must be strictly later than the database clock.

| Account type | Required role | Other conditions |
| --- | --- | --- |
| platform_admin | SUPER_ADMIN | Null tenant. The schema also requires no employee. |
| tenant_owner | OWNER | Live tenant and no employee |
| tenant_manager | MANAGER | Live tenant and eligible manager with BRANCH_MANAGER designation. Assignment may be null. |
| tenant_user | DATA_OPERATOR | Live tenant and eligible operator with DATA_OPERATOR designation and an assigned branch |

A live tenant is active or trial with no deletion timestamp. The query does not compare subscription due dates. Employee, designation and assigned branch are matched within the tenant. Employment must be active. The designation must be active, system-defined and login-eligible. An assigned branch must be active and undeleted. A pending transfer blocks login and session use from effective_at, even before the worker handles it.

## Independent decisions

| Dimension | Transition or guard | Consequence |
| --- | --- | --- |
| Account status | Active → inactive on deactivation. Eligible inactive → active on reactivation. | Inactive and locked block login. AccountLifecycle leaves a non-active account unchanged on deactivation. No public lock or unlock operation exists. |
| Employment | Deactivation and termination coordinate account retirement. Terminated staff need rehire. | Reactivation checks designation, salary and applicable manager capacity. A missing login may be provisioned. |
| Password | Issue or reset sets replacement and expiry. Successful replacement clears both. | An expired temporary password can coexist with an active account. Reactivation alone does not renew it. |
| Session | Signature, purpose, time, live eligibility and version must agree. | Revoking sessions alone does not deactivate the account. |
| Authorization | Role grants and target scope are checked for the operation. | An authenticated unassigned manager cannot perform same-branch operator actions. |

See the [conceptual lifecycle diagrams](https://github.com/1-ahsan/OmniLend/blob/documentation/docs/system-foundations/diagrams/state-machine/account-lifecycle.drawio) and [version triggers](database-design.md).

## Temporary credentials

TemporaryPassword uses crypto.randomInt to select twelve characters, including at least one uppercase letter, lowercase letter, digit from 2–9 and symbol from its alphabet. It shuffles the result. TEMPORARY_PASSWORD_TTL_HOURS defaults to 24 and must be an integer from 1 through 2147483647. PostgreSQL computes the expiry. Account passwords are hashed with bcrypt cost 12.

An issuer receives plaintext in the issuing response only. Login does not consume a temporary password. Until replacement, reset or expiry, successful login issues only a restricted token. The JWT can expire before the temporary password does.

Reset requires an active linked account. Provisioning can restore an eligible inactive, undeleted employee login by updating its role and issuing a temporary credential. Ordinary reactivation of an existing login preserves the credential. See [account routes](../api/account-lifecycle.md) and [password inputs](../api/authentication.md).
