# Person, Customer and Guarantor Management

Technical reference for development-v2 through migration 056. A Person is the tenant's canonical identity. Customer and Guarantor are independently established relationships. One Person can hold both roles across sales. A saved draft participant alone establishes neither.

[Conceptual designs and scenarios](https://github.com/1-ahsan/OmniLend/blob/documentation/docs/person-management/README.md#design-map) cover the shared correction reads in BE-PM1-04 (status) and BE-PM1-05 (preparation). BE-DOC-8 can reference these scenarios and continue with submission and review.

## Inventory

The [application mounts](../../services/api/src/app.js#L57) expose **six core operations with five distinct route permissions**. Two additional correction reads share the Person router. Counting those gives eight operations with seven route permissions. The separate correction router and Sale Draft routes are outside this inventory.

| Reference | Core HTTP operations | Scope |
| --- | ---: | --- |
| [Persons](api/persons.md) | 5 | Browse, search, exact lookup, profile and relationships. Also identifies the two correction reads. |
| [Customers](api/customers.md) | 1 | Established Customer by relationship ID |
| [Guarantors](api/guarantors.md) | 0 | Filtered discovery, relationship history and internal establishment |

There is no public permanent registration, standalone profile edit, verification, deletion or guarantee approval route. Internal approval services are available to a transaction-owning caller. No commercial sale approval endpoint invokes them in the reviewed implementation.

## Guides

- [Identity and lifecycle rules](technical/business-rules.md) · [Permissions and disclosure](technical/authorization-rbac.md)
- [Database design and physical ERDs](technical/database-design.md) · [Transactions, dependencies and sequences](technical/module-integration.md)
- [Frontend integration](technical/frontend-integration.md) · [Implementation issues](implementation-issues.md)
- Related contracts include [Sale Drafts](../../services/api/src/modules/sales/sale-draft/README.md), [Person Corrections](../../services/api/src/modules/identity/person/CORRECTIONS.md) and [Participation Policies](../organization-policies/api/participation-limits.md).

## HTTP contract

Use an authenticated Bearer session and JSON. The server sets `Cache-Control: no-store` on these paths. Successful core operations return 200, including both POST reads. Read `data` directly without requiring a success flag. Use hyphenated UUIDs. Person IDs, Customer IDs, Guarantor IDs and sale IDs are distinct.

| Status | Interpretation |
| --- | --- |
| 400 | Invalid identifier, supplied fields, CNIC, search or profile query |
| 401 | Missing or invalid authentication |
| 403 | Missing grant, ineligible actor or denied sensitive scope |
| 404 | Unavailable tenant record. Exact lookup instead returns 200 with null on a miss. |
| 409 | Identity review, stale version or relationship conflict in internal approval and related workflows. No public registration conflict route exists. |
| 503 | Identity protection unavailable, including key or integrity failures |
| 500 | Unexpected failure, including an unsuccessful required audit |

[Central error handling](../../services/api/src/app.js#L88) supplies `message`. Authentication responses can add fields. Never interpret an error as a negative identity match. Use synthetic examples only. Keep request bodies, profiles and identifiers out of logs.
