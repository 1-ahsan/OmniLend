# Identity implementation issues

[Guide index](README.md) · [Visibility matrix](technical/authorization-rbac.md) · [Approval contract](technical/module-integration.md#approval-contract)

Baseline `b02ca17`. Source review and isolated JavaScript checks used synthetic values and stub dependencies. No database-backed race, production disclosure or completed commercial sale was observed. Recommendations require separate approval.

## PM-01 · High · Suspected in-flight authorization risk

[Authentication](../../services/api/src/system-foundations/authentication/presentation/middlewares/TokenVerification.js#L19) supplies a session version. [Identity authorization](../../services/api/src/modules/identity/person/infrastructure/PostgresPersonRepository.js#L17) rechecks tenant, account, assignment, employment and live grant, but does not compare the original session version or lock the actor and grant through disclosure. [Sensitive detail](../../services/api/src/modules/identity/person/application/services/PersonService.js#L75) reads and audits after those checks. A reset or revocation during a request could leave a previously authorized response in flight. A changed branch already visible at recheck fails the assignment comparison.

Test paused reads across credential reset, branch move and grant removal. Define the required authorization point and revalidate freshness there. Compare [OP-01](../organization-policies/implementation-issues.md) and [PI-02](../product-installments/implementation-issues.md). No arbitrary branch access was established.

## PM-02 · High · Confirmed scope, unresolved disclosure policy

[051](../../services/database/migrations/051_person_correction_sensitive_permissions.js#L5) seeds operator preparation. [Preparation](../../services/api/src/modules/identity/person/application/usecases/corrections/GetCorrectionPreparationProfile.js#L7) checks operator and create authority and loads any tenant Person by ID, including a full CNIC. It audits the read but requires neither a pending request nor prior branch relationship. The [IMS service](../../apps/ims_web/src/features/person/services/correctionService.js#L13) does not visibly depend on that read.

This is specifically granted access. Whether tenant-wide disclosure is necessary for preparation is unsettled. Confirm the minimum fields and business justification, review audit visibility and test assigned operators with and without each grant across branches. Do not treat ordinary masked access as the only exposure boundary.

## PM-03 · High · Prospective approval integration risk

[Buyer resolution](../../services/api/src/modules/identity/customer/application/services/CustomerService.js#L16) and [guarantee establishment](../../services/api/src/modules/identity/guarantor/application/services/GuarantorService.js#L10) do not invoke the [separate correction guard](../../services/api/src/modules/identity/person/application/usecases/corrections/AssertSaleApprovalEligible.js#L6). In isolation the guard rejected pending changes and stale supplied versions but accepted an omitted version map. A future caller could approve against unreviewed or outdated identity data. No public sale-approval bypass exists in the reviewed routes.

Require a complete participant set and reviewed versions in the future approval coordinator. Recheck under lock through commit. Test a simultaneous correction, participant substitution, missing map and rollback of all relationships. Compare [PI-01](../product-installments/implementation-issues.md#pi-01).

## PM-04 · Medium · Confirmed historical constraint gap

[045](../../services/database/migrations/045_guarantor_foundation.js#L46) validates Customer establishment when the relationship is linked. Its [sale mutation guard](../../services/database/migrations/045_guarantor_foundation.js#L83) protects buyer, manager and branch only for guaranteed sales. [Customer reads](../../services/api/src/modules/identity/customer/infrastructure/PostgresCustomerRepository.js#L9) join on sale and buyer. A future reassignment of an unguaranteed establishing sale could hide the Customer from that join while the unique relationship still exists. No mounted reassignment path was found.

Preserve the original evidence for every establishing sale, including those without guarantors. Before implementing sale edits, test attempts to replace buyer, manager and branch and define allowed status transitions.

## PM-05 · Medium · Confirmed masking limitation

[Person validation and projection](../../services/api/src/modules/identity/person/domain/Person.js#L34) accept a nonblank free-text name and return it unchanged in masked views. A synthetic CNIC-shaped display name survived masking in isolation. The [IMS search guard](../../apps/ims_web/src/features/person/services/personService.js#L6) limits search inputs only. Misplaced sensitive values could therefore appear in directory results. The protected CNIC property itself remained masked.

Define acceptable display names and prevent identity numbers from entering public labels during creation and correction. Include legitimate multilingual names and numeric identifiers in tests.

## PM-06 · Medium · Confirmed representation limitation

[Income validation](../../services/api/src/modules/identity/person/domain/Person.js#L43) checks the decoded value, then formats through JavaScript Number. Excess digits lost during JSON decoding cannot be detected afterward. See [PI-03](../product-installments/implementation-issues.md). This could change the apparent precision of income evidence. No financial decision using this field was demonstrated. Prefer exact decimal strings, define numeric compatibility and test sub-cent values and the maximum before underwriting integration.

## PM-07 · Medium · Prospective consistency risk

[Relationship assembly](../../services/api/src/modules/identity/person/application/usecases/GetPersonRelationships.js#L10) reads the two roles separately. [Guarantee history](../../services/api/src/modules/identity/guarantor/infrastructure/PostgresGuarantorRepository.js#L15) is another read. Concurrent establishment could make the summary reflect different moments. No inconsistent response was reproduced. Treat this view as informational. Test overlapping reads and establishment before using it for decisions. If a single snapshot is required, read both roles and history in one statement or consistent snapshot. Revalidate participants inside the approval transaction.

## Coverage and operational limits

- [Draft resolution](../../services/api/src/modules/sales/sale-draft/application/DraftParticipants.js#L13) accepted an established CNIC with a different supplied name and kept the existing Person. [Approval resolution](../../services/api/src/modules/identity/person/application/usecases/ResolvePerson.js#L18) refused the same conflicting profile. This is a documented difference. Reconfirm the displayed permanent identity before eventual approval.
- [Key notes](../../services/api/src/modules/identity/person/KEYS.md) cover deployment and rotation. [Draft writes](../../services/api/src/modules/identity/person/application/services/PersonService.js#L23) can register checks earlier. Provision keys before enabling drafts. [CNIC immutability](../../services/database/migrations/048_person_correction_foundation.js#L41) also means encryption maintenance needs a separately reviewed migration strategy.
- No independent identity-proof verification or historic profile snapshot was found. Define evidence retention, participant review and financial references before Commercial Sale Management. Avoid treating a saved draft as an approved guarantee.
- Existing [Person](../../services/api/test/person-foundation.test.js), [Customer](../../services/api/test/canonical-customer.js), [Guarantor](../../services/api/test/guarantor-foundation.js), [draft](../../services/api/test/draft-identity.test.js) and [correction concurrency](../../services/api/test/person-correction-concurrency.js) tests were inspected without rerunning them.
