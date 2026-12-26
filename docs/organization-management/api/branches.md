# Branch Management — HTTP API

[Organization management](../README.md) · [Closure checks](../technical/business-rules.md#branch-closure-checks) · [Owner portal](../technical/frontend-integration.md#owner-portal-branches)

The [API](../../../services/api/src/app.js) mounts the [branch router](../../../services/api/src/modules/organization-management/branch/presentation/routers/branchRouter.js) at `/api/branch`. Send a normal `Authorization: Bearer <accessToken>` session and JSON for requests with bodies. The authenticated account must be a `tenant_owner` with a tenant ID and the listed grant. A manager, operator or platform administrator cannot use these endpoints even with a branch grant.

## Operations

| Method and path | Permission | Input | Success and data |
| --- | --- | --- | --- |
| `GET /api/branch/overview` | `branch:view` | None | 200 aggregate object |
| `POST /api/branch` | `branch:create` | New branch | 201 active branch |
| `GET /api/branch` | `branch:view` | None | 200 branch array, newest creation first |
| `GET /api/branch/:id` | `branch:view` | Branch UUID | 200 branch |
| `PUT /api/branch/:id` | `branch:update` | Partial profile | 200 updated branch |
| `PATCH /api/branch/:id/:status` | `branch:update` | Lowercase `active` or `inactive` | 200 branch with requested status |
| `DELETE /api/branch/:id` | `branch:delete` | Optional reason | 200 retained branch row with `deleted_at` set |

The path ID must be a hyphenated hexadecimal UUID. The server obtains the tenant from the session. Another tenant’s branch, a missing branch and a deleted branch all return 404 for a valid ID. Reads include inactive branches. The list has no pagination or server-side status filter.

## Creation and profile validation

```json
{
  "branchName": "Sector 7",
  "code": "LHR-007",
  "branchPhone": "+92 300-1234567",
  "branchAddress": "12 Main Road",
  "region": "Lahore",
  "openingDate": "2026-02-01"
}
```

The [validator](../../../services/api/src/modules/organization-management/branch/application/validators/BranchValidator.js) trims strings, rejects blanks, null characters and malformed Unicode, and measures field limits in Unicode code points. All fields except the opening date are required at creation.

| Field | Constraint |
| --- | --- |
| `branchName` | Up to 150 characters, including at least one Unicode letter |
| `code` | String up to 30 characters. ASCII letters and digits in groups separated by single internal hyphens, underscores or dots. Numeric strings keep leading zeros. |
| `branchPhone` | Up to 30 characters containing 10–15 digits, optional leading plus and optional single spaces or hyphens between digit groups. Formatting is retained. |
| `branchAddress` | Up to 500 characters, including at least one letter |
| `region` | Up to 100 characters, including at least one letter |
| `openingDate` | Real calendar date in `YYYY-MM-DD` format, excluding year 0000, or null. Omission on creation stores null. |

PUT accepts one or more editable fields on an active or inactive branch. The [update operation](../../../services/api/src/modules/organization-management/branch/application/usecases/branches/UpdateBranch.js) merges them into the locked row. Omitted fields retain their values. Providing `code` returns 400 even when unchanged. Unrecognized properties such as `tenantId` or `status` are ignored and cannot satisfy the minimum editable-field requirement.

This PUT changes the region and clears the opening date.

```json
{"region":"North","openingDate":null}
```

## Response shapes

The [controller](../../../services/api/src/modules/organization-management/branch/presentation/controllers/branchController.js) returns `success`, `message` and `data` on all seven successful operations. A detail response in UTC illustrates the snake_case branch row. Creation, update, status change and deletion use the same row shape. Older rows may contain null contact or address fields.

```json
{
  "success": true,
  "message": "Branch retrieved successfully",
  "data": {
    "id": "22222222-2222-4222-8222-222222222222",
    "tenant_id": "11111111-1111-4111-8111-111111111111",
    "branch_name": "Sector 7",
    "code": "LHR-007",
    "branch_phone": "+92 300-1234567",
    "branch_address": "12 Main Road",
    "region": "Lahore",
    "opening_date": "2026-02-01T00:00:00.000Z",
    "created_at": "2026-02-01T08:00:00.000Z",
    "updated_at": "2026-02-01T08:00:00.000Z",
    "status": "active",
    "deleted_at": null
  }
}
```

List returns these rows in `data`, or `[]`. Overview returns numeric camelCase counters for the authenticated tenant's non-deleted branches.

```json
{
  "success": true,
  "message": "Branch overview fetched successfully",
  "data": {
    "totalBranches": 3,
    "activeBranches": 2,
    "inactiveBranches": 1,
    "assignedManagers": 2,
    "unassignedBranches": 2
  }
}
```

In this example two active managers share one branch. `assignedManagers` counts active manager employees assigned to non-deleted branches. `unassignedBranches` counts branches without any such employee. Neither metric tests login status. Subtracting manager count from total branches gives an unreliable vacancy count.

## Status and deletion

Use `PATCH /api/branch/:id/inactive` to deactivate and `PATCH /api/branch/:id/active` to activate. A valid repeat returns 200 without a second status write, event or notification. Deactivation and DELETE accept no body or a JSON object such as the following.

```json
{"reason":"Moving operations to the central office"}
```

When supplied, the reason must be a string of 1–500 UTF-16 code units after trimming, with no null character. It is stored in audit metadata. Activation ignores any supplied reason.

**Confirm draft loss before DELETE.** Both active and inactive branches are eligible for deletion subject to the [closure checks](../technical/business-rules.md#branch-closure-checks). DELETE retains the previous status, stamps `deleted_at` and returns the row. Repeating DELETE returns 404. No restore route exists.

## Error handling

| HTTP status | Trigger and recovery |
| --- | --- |
| 400 | Malformed ID, invalid fields, code in PUT, invalid status segment, unsupported package or invalid reason. Correct the input. |
| 401 | Missing, invalid, revoked or expired session. Reauthenticate. |
| 403 | Wrong account or token purpose, missing permission, unavailable tenant or exhausted package capacity. Check the message before retrying. |
| 404 | Missing, foreign or deleted branch. Refresh the list. |
| 409 | Duplicate code, unresolved financial or stock checks, active employee assignment or concurrent correction conflict. Resolve the reported condition and refresh. |
| 500 | Unexpected transaction failure. Refresh the affected state before repeating a write. |

An open transfer produces this 409 response.

```json
{"message":"Resolve open stock transfers"}
```

Read the HTTP status and `message`. Authentication failures may also include `success: false`. See [implementation issues](../README.md#branch-implementation-issues) for the current creation message.
