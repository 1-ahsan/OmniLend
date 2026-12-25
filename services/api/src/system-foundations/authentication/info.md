# Authentication quick reference

The active router is mounted by src/app.js. The login example shows an abbreviated ordinary session.

[Current HTTP contract](../../../../../docs/system-foundations/api/authentication.md) · [Account operations](../../../../../docs/system-foundations/api/account-lifecycle.md)

##  API Routes

### 1 Login User

**Endpoint:**

`POST /api/auth/login`

**Description:**

Authenticates a user using their email and password.

**Authentication Required:** No.

**Request Headers:**

```http
Content-Type: application/json
```

**Request Body:**

```json
{
    "email": "admin@example.test",
    "password": "<credential>"
}
```

**Successful Response:**

HTTP Status: `200 OK`

```json
{
    "success": true,
    "message": "Login successful",
    "data": {
        "accessToken": "<token>",
        "user": {
            "id": "<user UUID>",
            "email": "admin@example.test",
            "accountType": "platform_admin",
            "tenantId": null,
            "employeeId": null
        }
    }
}
```

**Invalid Credentials Response:**

HTTP Status: `401 Unauthorized`

```json
{
    "success": false,
    "message": "INVALID_CREDENTIALS"
}
```

The same public authentication error is returned for nonexistent, inactive, and locked accounts to avoid revealing account information.

**Invalid Request Response:**

HTTP Status: `400 Bad Request`

```json
{
    "success": false,
    "message": "Email is required"
}
```

### Mounted operations

| Method | Endpoint | Session |
| --- | --- | --- |
| POST | /api/auth/login | Public |
| POST | /api/auth/replace-password | Restricted |
| POST | /api/auth/change-password | Ordinary |
| GET | /api/auth/me | Ordinary |

Login and password success include data.permissions and data.mustChangePassword. A required replacement returns an empty permission list. Use the restricted token only to set a new password, then switch to the returned ordinary credentials.

## Authentication middleware

authenticateToken verifies the Bearer JWT, checks the current account and token version, then builds req.user from persisted identity. Invalid sessions return 401. A valid session with the wrong route purpose returns 403. Permission middleware and resource checks are separate.
