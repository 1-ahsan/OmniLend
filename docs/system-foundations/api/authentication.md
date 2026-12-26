# BE-SF1 — Authentication

Base path `/api/auth`. Send JSON. Use [session handling](../technical/frontend-integration.md) and [eligibility rules](../technical/business-rules.md). No endpoint in this router requires an RBAC code. The final three require the exact Bearer purpose shown.

| Method and path | Gate | Body | 200 message |
| --- | --- | --- | --- |
| POST /login | Public | email, password | Login successful |
| POST /replace-password | replace_password | newPassword | Password changed |
| POST /change-password | access | currentPassword, newPassword | Password changed |
| GET /me | access | None | Profile retrieved successfully |

## Scenario-to-endpoint mapping

Sign-in and protected requests recheck account, role and applicable tenant and staff eligibility. A pending transfer blocks staff access from its effective time. A temporary password grants only replacement access. After replacement or change, use the returned ordinary credentials. Earlier sessions fail revalidation.

| Scenario | Endpoint | Decision and recovery |
| --- | --- | --- |
| BE-SF1-01 | `POST /api/auth/login` | Public. Invalid input gives 400. Failed credentials or eligibility give 401. Replacement required means restricted access and empty permissions. |
| BE-SF1-02 | `POST /api/auth/replace-password` | Use only the restricted session before both expiries. Weak or reused passwords give 400. An expired or stale session gives 401 and a valid ordinary session gives 403. |
| BE-SF1-03 | `POST /api/auth/change-password` | An ordinary session and current password are required. A restricted session gives 403. A failed comparison or eligibility recheck gives 401. Weak or reused passwords give 400. Use the new session on success. |
| BE-SF1-04 | `GET /api/auth/me` | An ordinary session returns the role-specific profile and current permissions. A failed employee recheck gives 401. A valid restricted session gives 403. |

## POST /api/auth/login

| Field | Required | Validation |
| --- | --- | --- |
| email | Yes | Nonempty string, trimmed and lowercased. One @ with nonempty parts and a dot in the domain, no whitespace. |
| password | Yes | Nonempty string, at most 72 UTF-8 bytes. Sent unchanged. |

```json
{"email":"owner@example.test","password":"<current credential>"}
```

The server finds an eligible account by case-insensitive email, checks bcrypt and conditionally updates last_login_at against the account version. A failed comparison, unavailable account or lost update returns 401. A successful ordinary sign-in returns the following shape. Permission arrays in examples are abbreviated.

```json
{
  "success": true,
  "message": "Login successful",
  "data": {
    "accessToken": "<signed token>",
    "mustChangePassword": false,
    "user": {
      "id": "<user UUID>", "tenantId": "<tenant UUID>", "employeeId": null,
      "accountType": "tenant_owner", "branchId": null, "role": "OWNER",
      "mustChangePassword": false, "email": "owner@example.test",
      "fullName": null, "designation": null
    },
    "permissions": ["branch:view", "manager:view"]
  }
}
```

Employee sessions include linked employee identity and any assigned branch. Platform tenantId is null. For a temporary credential both mustChangePassword flags are true and permissions is an empty array. The returned token can only replace the password. Login does not consume the temporary password.

## POST /api/auth/replace-password

```http
POST /api/auth/replace-password
Authorization: Bearer <restricted token>
Content-Type: application/json

{"newPassword":"<new credential>"}
```

Supply the restricted session before either expiry. No currentPassword comparison is required. Successful replacement clears the temporary expiry and replacement flag, changes the version and returns the login data shape with a fresh ordinary token and current permissions.

## POST /api/auth/change-password

```json
{"currentPassword":"<current credential>","newPassword":"<different credential>"}
```

Use the ordinary token. currentPassword must be a string of at most 72 bytes matching the stored hash. Both password operations require a new string of at least 12 JavaScript UTF-16 code units, at most 72 UTF-8 bytes, containing a Unicode letter and at least one number, punctuation character or symbol. The current password cannot be reused. Placeholders illustrate structure only.

Both operations return HTTP 200 with `{"success":true,"message":"Password changed","data":...}` after the [transaction](../technical/module-integration.md) commits. Replace local credentials immediately. A retry with the previous token can fail even after a successful write.

## GET /api/auth/me

Send no user ID. Owner and platform sessions return this projection.

```json
{"success":true,"message":"Profile retrieved successfully","data":{"id":"<user UUID>","tenantId":null,"accountType":"platform_admin","role":"SUPER_ADMIN","permissions":["tenant:create"]}}
```

Managers and operators receive an employee projection instead. Example data follows.

```json
{
  "fullName":"Example Operator","email":"operator@example.test",
  "phone":"<private phone>","cnic":"<private identifier>",
  "designation":"Data Operator","joiningDate":"2026-01-12",
  "branch":{"id":"<branch UUID>","name":"Example Branch","code":"EX"},
  "salary":"35000.00","bonus":"0.00","permissions":["person:view"]
}
```

Branch can be null for an unassigned manager. Money is projected as text. Employee contact, identity and compensation fields are private. This response does not issue credentials.

## Failure contracts

| HTTP | Operation | Response or handling |
| --- | --- | --- |
| 400 | Login validation | success false with message Email is required, Password is required, Invalid email format or Invalid password |
| 401 | Login rejection | `{"success":false,"message":"INVALID_CREDENTIALS"}` |
| 401 | Missing, malformed, expired or stale Bearer session | `{"success":false,"message":"Invalid or expired access token."}` |
| 403 | Valid session used for the wrong route purpose | `{"success":false,"message":"Invalid token purpose."}` |
| 400 | Password rules or reuse | message only, including Choose a different password |
| 401 | Password comparison or locked recheck fails | `{"message":"Invalid credentials"}` |
| 401 / 403 | Employee profile recheck or unsupported identity | Invalid session / Employee access required |
| 500 | Unclassified error | `{"message":"An unexpected server error occurred."}` |

The login validator runs before controller cache headers. Credential and session errors should not be used to identify registered emails. See [BE-SF1 scenarios (design)](https://github.com/1-ahsan/OmniLend/blob/documentation/docs/system-foundations/use-cases/authentication.md).
