# Frontend integration

## Requests

Send JSON and the exact form `Authorization: Bearer <token>` with one space and no embedded whitespace. The configured JSON limit is 1 MB. [Express configuration](../../../services/api/src/app.js) permits the following browser origins and preflight values.

| Setting | Values |
| --- | --- |
| Origins | HTTP localhost and 127.0.0.1, each on ports 4271, 4272 and 4273 |
| Methods | GET, POST, PUT, PATCH, DELETE, OPTIONS |
| Headers | Content-Type, Authorization, Idempotency-Key |

CORS is a browser policy. Authentication and account mutations have no replay contract just because the header is permitted.

## Client flow

1. Send [login](../api/authentication.md). Check data.mustChangePassword before constructing navigation. With a restricted token expose only replacement. Do not call /me to bootstrap that session.
2. After either password operation replace the entire credential result. The old version is invalid. Use returned permissions and identity instead of decoding a token to select a branch.
3. Refresh /me on ordinary session restoration. Employee profile data differs from the login identity. Handle null branch for unassigned managers. Apply permission codes alongside role, record scope and current branch.
4. Clear a rejected session. A wrong current password also returns 401, so distinguish the change form error from a rejected Bearer token. On 403 check purpose and scope. On 409 reload account and employment state separately.
5. Following a lost response to an [issuer action](../api/account-lifecycle.md), verify the outcome before another reset. A second reset invalidates the first password. After a lost change response try signing in with the new credential.

## Private data

Honor Cache-Control no-store on login controller responses, password results, /me and credential delivery. Some failures occur before those handlers. Do not retain bodies merely because a header is absent. Clear temporary values after handoff. Exclude tokens, password inputs, CNIC, salary and contact details from logs, analytics, persistent browser storage and screenshots.

There is no mounted refresh or logout endpoint. Clearing client state alone cannot revoke other copies of a valid token.
