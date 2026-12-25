# Legacy authentication example

This directory is not mounted by src/app.js. The example below records the earlier login-only design. Use [active authentication](../security/authentication/info.md) for current behavior.

[Current HTTP contract](../../../../docs/system-foundations/api/authentication.md) · [Account operations](../../../../docs/system-foundations/api/account-lifecycle.md)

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
    "message": "Invalid email or password"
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

### Historical route summary

This tree defined POST /api/auth/login. Its historical responses do not describe the active error contract.
