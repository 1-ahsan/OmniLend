# OmniLend backend development

## Scope and permissions

- Work only inside `services/api`. Leave frontend applications and unrelated files untouched. If a task requires changes outside this directory, explain why and obtain explicit scope approval first.
- Read relevant source, schema, migrations and Git status before planning. Read-only inspection and safe verification are allowed without additional project approval. Respect environment permissions.
- Treat existing code as the source of truth. Verify modules, methods, schema, dependencies and business rules before relying on them. Never expose credentials or secrets.
- Present a short plan and affected files, then wait for user approval before creating, editing or deleting files. Once approved, implement only that scope. Request approval for additional changes.
- Preserve uncommitted work. Never overwrite user changes. Do not automatically commit or push.
- Avoid unsolicited refactoring, unrelated fixes, unnecessary files and whole-file rewrites. Report unrelated bugs separately.
- Obtain explicit approval before renaming existing identifiers or files, removing functionality, changing API contracts, introducing dependencies, frameworks or architectural patterns, or running destructive database operations.

## Architecture and conventions

Use Node.js, Express, PostgreSQL and JavaScript ES modules. Follow the target module's existing naming, capitalization and directory layout.

- Keep domain entities, rules and repository contracts in the domain layer. Keep business logic independent of Express and PostgreSQL.
- Implement individual operations in application use cases. Use application services for coordination and public interfaces where present. Preserve existing direct controller-to-use-case wiring where applicable.
- Keep SQL in infrastructure repositories. Use parameterized queries and existing shared database utilities.
- Define endpoints and middleware in presentation routers. Use arrow-function controller handlers to extract input, invoke application operations and return established HTTP responses. Keep business logic out of controllers.
- Use classes for repositories, services and use cases, constructor injection and async/await. Wire dependencies in the module entry point. Reuse shared components and follow existing error handling and JSON formats.
- For new operations, work from domain and repository contracts through repository implementation, use case, service where needed, controller, router and dependency registration. Add only necessary layers. Comment complex logic sparingly.

## Access control

- Branch Management currently requires tenant-owner access and the endpoint permission. Review the owner-only restriction and branch scoping before granting managers branch permissions.

- Preserve authentication and permission middleware. Enforce role, permission, tenant and branch restrictions for each operation. Do not copy disabled permission checks as a precedent.
- Derive actor and tenant identity from verified authentication context such as `req.user`. A client-supplied tenant ID never proves authorization.
- Validate resource ownership and branch access. Scope tenant data reads and writes in the database, including related records, to prevent cross-tenant access.

## Database integrity and audit logging

- Use PostgreSQL transactions for dependent changes. Reuse `PostgresUnitOfWork` where appropriate. Pass the same client to every participating repository and audit call. Ensure rollback on failure and release the client on every path.
- Consider concurrent operations across branches, especially deletion of referenced products or installment plans and simultaneous financial updates. Apply row locks and database constraints where needed.
- Use new node-pg-migrate migrations for schema changes. Preserve existing migrations. The current migration directory is `services/database/migrations`, outside the API scope. Obtain scope approval before editing there.
- Reuse `AuditLogService` from `src/shared/audit-logging` for creation, updates, deletion, financial changes, approvals, rejections and other sensitive actions. Include actor, tenant, branch, entity and previous and new values where applicable.
- Keep atomic audit writes in the business transaction. Preserve owner visibility for important financial changes and sensitive deletions through existing audit and notification mechanisms where implemented.

## Financial workflows and branch lifecycle

- Sales, Installment Agreement, Purchase and Payment operations must derive tenant and actor from authenticated context and verify permission, branch access and resource ownership.
- In one transaction, lock the authenticated tenant row `FOR UPDATE`, then the tenant-scoped branch row `FOR SHARE` before checking status or locking financial records. Hold locks through commit to prevent races with deactivation and deletion.
- Require an active branch for new business. Allow authorized settlement of existing obligations on inactive branches. Deleted branches are read-only. Preserve financial history.
- Validate all relationships within the tenant and branch. Match sales to customers, installments to sales, purchases to vendors and payments to the corresponding obligation and counterparty.
- Write financial changes and centralized audit records atomically using the same client. Flag important events and notify tenant owners in the transaction.
- Require PostgreSQL concurrency tests for competing financial writes and races against branch deactivation and deletion. Financial workflow concurrency remains unverified until these modules are implemented and tested.

## Verification and reporting

- Check imports, constructor wiring, method signatures, routes, middleware and the final diff. Run relevant tests or safe checks. State what ran, the results and any limitations. Never claim unperformed tests passed.
- Keep communication concise and technical. Ask only for required approvals or decisions that cannot safely be inferred. Avoid repeating source files in chat.
- After implementation, report under these headings in order. Use “None” for empty categories. Include file paths and purposes, endpoint methods and paths, and any assumptions or blockers.

1. **Implemented**
2. **Modified files**
3. **New files**
4. **Deleted files**
5. **Database changes**
6. **API changes**
7. **Verification**
8. **Pending issues**
