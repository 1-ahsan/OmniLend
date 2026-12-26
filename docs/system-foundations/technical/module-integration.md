# Component and transaction map

[app.js](../../../services/api/src/app.js) mounts [system-foundations/authentication](../../../services/api/src/system-foundations/authentication/) at /api/auth. The [retired login example](../../../services/api/src/system-foundations/authentication/legacy-login.md) documents the earlier design. AuthController delegates to LoginUser, ChangePassword and GetSelfProfile. The [authorization service](../../../services/api/src/system-foundations/authorization/) supplies effective codes.

## Execution boundaries

| Flow | Coordination and failure boundary |
| --- | --- |
| LoginUser | Find eligible user, compare hash, conditionally update last login, resolve ordinary grants and issue credentials. Separate pool calls allow the timestamp to persist if later work fails. No login audit event is emitted here. |
| TokenService | Signs id, tenantId, accountType, token_version and purpose using HS256, issuer omnilend-api, audience omnilend, required JWT_SECRET and JWT_EXPIRES_IN default 15m. JWT timing includes iat and exp. |
| authenticateToken | Verify signature, algorithm, issuer, audience and expiration. Require finite exp, integer version and access or replace_password purpose. |
| PostgresAuthRepository.session | Match id, null-safe tenant, account type and version under [eligibility rules](business-rules.md). A mismatch between persisted replacement flag and claims gives 401. A valid session used on the other purpose gives 403. |
| GetSelfProfile | Owner and platform use session identity. Employee reads recheck tenant, user, employee, version, type and eligibility. Permissions are a separate read. |
| ChangePassword | [PostgresUnitOfWork](../../../services/api/src/config/PostgresUnitOfWork.js) begins a transaction. Revalidate with FOR UPDATE OF u, compare credentials as applicable, update under version and expiry guards, record the event, resolve permissions and build credentials. Commit before response. A competing stale request fails. |
| Provisioning | CreateTenant passes its client into UserService.createUser. Manager and employee operations delegate to [users](../../../services/api/src/system-foundations/users/). AccountLifecycle reuses the client or opens a unit of work. CreateUser resolves the role and hashes the password. Temporary issue, audit and applicable notifications participate in the write. |

PostgresUnitOfWork rolls back on exceptions and releases its client in finally. Request-level authentication reads are separate from later business locks. See the [internal sequences](../diagrams/sequence/session-authorization.drawio).

## Security events

AccountEvents records important user_account or platform_account actions with actor, entity, tenant, branch and selected changes. Examples include account.created, account.restored, account.password_reset, account.password_replaced, account.password_changed, account.deactivated, account.reactivated and account.sessions_revoked. Password completion passes null old and new values. Issuance records role and employee metadata without the credential.

Manager issue, reset, password completion and status changes request owner notification. Operator reset also requests it with a deduplication key derived from the audit ID. Recipients are active, undeleted tenant owners with the OWNER role. An empty recipient list skips insertion. Audit and requested notification failures propagate inside the transaction.

## Regression references

These [test definitions](../../../services/api/test/) describe coverage, not an execution result.

| File | Checks to revisit |
| --- | --- |
| account-lifecycle.test.js | Onboarding, password categories, restricted access, expiry, revocation, concurrent reactivation, platform audit and rollback |
| self-profile.test.js | Employee projection and agreement with product middleware grants |
| effective-permissions.test.js | Unique sorted codes and lookup failures |
| cors.test.js | IMS preflight with idempotency header |
| manager-management.test.js and employee-accounts.test.js | Issuance, scope and lifecycle effects |
| employee-operations.test.js | Employment changes and transfers |

## Implementation caveats

CreateTenant throws untyped validation and duplicate errors. The global handler can therefore return a generic 500 for those inputs. Login timestamp updates are separate from permission retrieval. The eligibility query does not enforce a subscription due-date cutoff. There is no public lockout, token refresh, logout or standalone account administration route.
