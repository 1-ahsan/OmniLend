# Organization Policies

Technical reference for the [mounted API](../../services/api/src/app.js) and [module wiring](../../services/api/src/modules/organization-policies/index.js) through migration 056. The module maintains tenant configuration and resolves rules for [Organization Management](../organization-management/README.md) and sales. Consumers remain responsible for enforcing the returned rules.

## HTTP contract

Use Bearer authentication and JSON under `/api/organization-policies`. Each reference lists the relative routes, permissions, accepted fields, response projections and exceptions. The examples assume an owner, available scopes and illustrative dates. Replace example UUIDs with visible records and advance dates as needed.

| API | Operations | Permission namespace |
| --- | ---: | --- |
| [Designation management](api/designations.md) | 6 | `designation` |
| [Salary policies](api/salary-policies.md) | 7 | `salary-policy` |
| [Manager capacity](api/manager-limits.md) | 7 | `manager-limit` |
| [Attendance policies](api/attendance-policies.md) | 7 | `attendance-policy` |
| [Holidays](api/holidays.md) | 4 | `holiday` |
| [Bonus policies](api/bonus-policies.md) | 8 | `bonus-policy` |
| [Participation limits](api/participation-limits.md) | 4 | `participation-limit` |

43 operations use 17 distinct grants. POST returns 201. Other successes return 200 with the same `{success:true,data}` envelope. Paged lists put `items`, `page` and `limit` in `data`. Send positive decimal query strings without leading zeros (up to eight digits), page 1 and limit 20 by default, limit at most 100. Use literal `true` or `false` for flags and hyphenated UUIDs for IDs. Send only documented fields.

| HTTP | Handling |
| --- | --- |
| 400 | Correct invalid fields, dates, UUIDs, paging or unsupported options. |
| 401 | Authenticate again for missing, invalid or expired credentials. |
| 403 | Check role, grant, current assignment and owner-only options. |
| 404 | The target is missing or invisible in this scope. |
| 409 | Refresh state and review overlapping versions, active dependencies, stale targets or calendar conflicts. |
| 500 | Unexpected server failure. Reconcile state before retrying. |

Read `message` on failure. An owner-only query key excluded by the caller’s field allowlist can yield 400 before an authorization check. Some responses add a machine-readable `code` or conflict details. Do not depend on a uniform error envelope. Employee salary validation can separately return 422.

## Guides

- [Business rules and defaults](technical/business-rules.md) · [Authorization and RBAC](technical/authorization-rbac.md)
- [Database design and ERDs](technical/database-design.md) · [Transactions, consumers and sequences](technical/module-integration.md)
- [Frontend integration](technical/frontend-integration.md) · [Shared services](../shared-services/README.md)
- [Implementation issues and review limits](implementation-issues.md)
- [Conceptual designs and use cases](https://github.com/1-ahsan/OmniLend/blob/documentation/docs/organization-policies/README.md)
