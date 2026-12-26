# Organization Policies storage

[Module](../README.md) · [Resolution rules](business-rules.md) · [Organization Management schema](../../organization-management/technical/database-design.md)

Migration sources through 056, including employee dependencies and the two subsequent tenant migrations

[018](../../../services/database/migrations/018_create_employee_designations.js) · [019](../../../services/database/migrations/019_create_salary_policies.js) · [020](../../../services/database/migrations/020_create_manager_limit_policies.js) · [021](../../../services/database/migrations/021_create_attendance_policies.js) · [022](../../../services/database/migrations/022_create_organization_holidays.js) · [023](../../../services/database/migrations/023_create_bonus_policies.js) · [025](../../../services/database/migrations/025_employee_foundation.js) · [026](../../../services/database/migrations/026_employee_salary_and_designation_history.js) · [027](../../../services/database/migrations/027_employee_transfers.js) · [028](../../../services/database/migrations/028_salary_defaults.js) · [029](../../../services/database/migrations/029_manager_limit_defaults.js) · [030](../../../services/database/migrations/030_attendance_defaults.js) · [054](../../../services/database/migrations/054_participation_limit_policies.js) · [055](../../../services/database/migrations/055_tenant_identifiers.js) · [056](../../../services/database/migrations/056_subscription_payments.js)

## Physical relationships

The ERDs show key and rule-bearing column projections. Repeated parent boxes identify the same physical table. Main rows have a UUID primary key `id`, required `tenant_id → tenants.id`, creation timestamp and creator. User, designation and branch references include `tenant_id`. System designations permit a null creator. Junction rows inherit tenancy through composite keys.

### [Workforce and pay ERD](../diagrams/entity-relationship/workforce.drawio)

- 018 seeds six active system designations for tenants, including on tenant insert. Only BRANCH_MANAGER and DATA_OPERATOR are login eligible. SALES_AGENT, RECOVERY_AGENT, SECURITY_GUARD and SWEEPER are non-login. The system tuple is constrained and tenant plus system code is unique. Custom rows require a creator and exclude reserved names. Separate partial unique indexes cover global and per-branch names after NFKC, whitespace normalization and lowercasing, including inactive rows. Employee assignment checks in 025–026 protect active dependencies. Migration 027 ties both source and destination designation IDs on transfers to the same tenant through composite foreign keys.
- 019 stores inclusive `numeric(12,2)` salary bounds, minimum at least zero and maximum at least minimum. Null designation means tenant. 028 records salary decision provenance on employee history so system decisions need no fabricated policy FK.
- 020 stores a positive integer ceiling. Null branch means tenant. Both families separate global and scoped GiST exclusions over timestamp ranges within a tenant.

### [Working calendar ERD](../diagrams/entity-relationship/calendar.drawio)

021 enforces tenant date exclusion, recognized timezone and same-day office duration exceeding nonnegative grace. The working-day primary key comprises tenant, policy and ISO weekday (1–7). Deferred triggers require at least one day. 022 allows only one uncancelled holiday per tenant and date. Cancellation timestamp, actor and reason travel together. Holidays have no schedule FK.

028–030 add `reset_mode`, `original_effective_to` and `cancelled_at` to salary, capacity and attendance respectively. A cancelled future version has end equal to start and occupies an empty range. Ordinary periods have a positive duration or no end. Reset metadata preserves the decision without deleting history.

### [Incentives and participation ERD](../diagrams/entity-relationship/incentives.drawio)

023 excludes overlapping date ranges per tenant and `policy_key`. The key groups versions. The designation junction primary key includes tenant, version and designation. Deferred checks require coverage. `published_in` (xid8) binds new links to publication. History guards restrict later changes. A discontinued row carries both actor and timestamp and may have zero duration. Fixed money `numeric(12,2)` and percentage `numeric(7,4)` are mutually exclusive. The optional monetary threshold is nonnegative.

054 excludes overlapping timestamp ranges per tenant. Three nullable nonnegative integers hold role and combined limits. [Publication SQL](../../../services/api/src/modules/organization-policies/infrastructure/repositories/PostgresParticipationLimitRepository.js#L23) closes and opens at one boundary, at least one microsecond beyond the prior start. 055–056 address tenant identifiers and subscription payments and add no policy families. Apply the normal migration chain before using these APIs.
