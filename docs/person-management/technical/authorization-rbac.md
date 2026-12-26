# Authorization and sensitive access

[Person API](../api/persons.md) · [Customer API](../api/customers.md) · [Guarantor contract](../api/guarantors.md)

[044](../../../services/database/migrations/044_person_identity_permissions.js) and [045](../../../services/database/migrations/045_guarantor_foundation.js) seed nine identity grants. Five are distinct core route grants, three add conditional HTTP access and one is internal establishment authority. The correction permissions below the matrix are counted separately.

| Grant | Owner | Manager | Data operator | Effect |
| --- | --- | --- | --- | --- |
| `person:search` | Yes | Yes | Yes | Both directory routes |
| `person:lookup` | Yes | Yes | Yes | Exact CNIC match, also required for approval resolution |
| `person:view` | Yes | Yes | Yes | Person detail and nested Customer profile |
| `person:view_relationships` | Yes | Yes | Yes | Relationship summary with Customer view |
| `customer:view` | Yes | Yes | Yes | Customer detail, filter, relationship summary and approval guard |
| `person:view_sensitive` | Yes | Scoped | — | Ordinary full detail with Person view |
| `guarantor:view` | Yes | Yes | Yes | Guarantor filter and optional summary |
| `guarantor:history` | Tenant | Own branch | — | Participation rows within a permitted summary |
| `guarantor:establish` | — | Own branch | — | Internal approval only |

[Actor checks](../../../services/api/src/modules/identity/person/infrastructure/PostgresPersonRepository.js#L17) reuse [authentication eligibility](../../../services/api/src/system-foundations/authentication/infrastructure/authenticationContext.js), verify stored tenant, user, role, employee, branch, password state and live grants. Staff require active assignment, even managers who can sign in unassigned elsewhere. An owner operates without an employee branch. No platform administrator grant is seeded. Supplying a tenant or branch ID does not choose scope.

## Visibility by purpose

- Directory, exact lookup, masked detail, Customer detail and permitted relationship existence span the tenant. Branch scope on history does not conceal the existence of a Guarantor. Customer and Guarantor filters each require the relevant view grant.
- [Ordinary sensitive detail](../../../services/api/src/modules/identity/person/application/services/PersonService.js#L78) requires both view grants. Owner can read any tenant Person. A manager needs the branch of the first established Customer relationship. Later sales, current guarantees and a guarantor-only relationship confer no such access.
- [Correction status](../../../services/api/src/modules/identity/person/application/usecases/corrections/GetPersonCorrectionStatus.js) adds `person_correction:status` to Person view for all three roles. [Preparation](../../../services/api/src/modules/identity/person/application/usecases/corrections/GetCorrectionPreparationProfile.js) requires operator, Person view, `person_correction:prepare_sensitive` and `person_correction:create`. This is an independent, audited full-profile path across the tenant, with no existing request or Customer origin test.
- A manager handling a pending correction can receive the current full profile through [correction detail](../../../services/api/src/modules/identity/person/application/usecases/corrections/GetPersonCorrection.js) with proposal and sensitive-review grants. This follows the request branch. Owners get correction metadata only. See [049](../../../services/database/migrations/049_person_correction_permissions.js), [051](../../../services/database/migrations/051_person_correction_sensitive_permissions.js) and the [correction contract](../../../services/api/src/modules/identity/person/CORRECTIONS.md).
- [Draft access](../../../services/api/src/modules/identity/person/application/services/PersonService.js#L12) separates draft grants from Person lookup or view. Branch staff may see full provisional data in their authorized draft. Established draft participants stay masked even for someone entitled to a separate sensitive read.
