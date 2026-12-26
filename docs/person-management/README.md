# Person, Customer and Guarantor Management

Independent reconstruction of OmniLend business behavior from development-v2 revision `91b01c1` and the accompanying [technical reference](https://github.com/1-ahsan/OmniLend/blob/development-v2/docs/person-management/README.md). This module covers identity discovery and disclosure. It leaves earlier academic designs intact.

## Business boundary

OmniLend distinguishes a person being considered for a draft, a permanent identity, the roles that identity has acquired and the sales in which it participated. The people described by these records do not initiate self-service registration here.

Each initiator needs an [authenticated session](../system-foundations/use-cases/authentication.md), an eligible active or trial organization and the applicable grants. Staff must have active employment and an active branch assignment. All projections stay within the authenticated organization. Actor lists present alternatives. A refusal leaves the requested business change unapplied.

| Initiator | Responsibility and limits |
| --- | --- |
| Tenant owner | Discover identities, inspect ordinary full profiles and tenant-wide guarantee history with the required authority. Draft participants are masked. No correction preparation or sale establishment authority follows from ownership. |
| Assigned manager | Discover across the tenant. Ordinary full disclosure follows the first Customer branch. Guarantee history follows the manager’s current branch. Review of a pending correction follows its handling branch under separate grants. |
| Data operator | Discover and read masked profiles, prepare provisional participants and use separately authorized correction preparation. No ordinary full reveal, guarantee history or final approval. |

## Design map

| Specification | Scenarios | HTTP operations |
| --- | --- | ---: |
| [Person identity](use-cases/person-identity.md) | BE-PM1-01 through BE-PM1-05 | 6 |
| [Customer and Guarantor relationships](use-cases/relationships.md) | BE-PM2-01 and BE-PM2-02 | 2 |

[Canonical identity map](diagrams/identity/canonical-person.drawio) · [Participant lifecycle](diagrams/state-machine/person-identity.drawio) · [Role lifecycle](diagrams/state-machine/relationships.drawio)

Each specification links the actor map and one sequence and activity page per scenario. Match pages by ID. Browsing and prefix search serve one goal. BE-PM1-04 and BE-PM1-05 are shared reads for BE-DOC-8 to reference. They are counted once here. Other correction and draft actions are dependencies.

## From provisional participation to established identity

1. **Prepare a draft.** Branch staff select a known Person or supply a CNIC. A new identity needs a complete provisional profile including name, phone and address. The same identity cannot fill two positions in one draft, even through different references. A saved draft contributes to [participation limits](../organization-policies/use-cases/participation-limits.md). It creates no permanent relationship.
2. **Recheck a draft.** Authorized branch staff may edit provisional details, including CNIC. An existing permanent match takes precedence over draft input. Reopening can therefore show a masked established Person. A read does not rewrite the draft. Discarding a draft removes its provisional participation without deleting permanent records.
3. **Establish a relationship.** The [internal approval components](https://github.com/1-ahsan/OmniLend/blob/development-v2/docs/person-management/technical/module-integration.md#approval-contract) support a branch manager acting within a qualifying sale. Resolve a current reference and version or a complete matching profile. Conflicting supplied values require review. A new permanent identity must acquire a Customer or Guarantor relationship backed by an approved sale in the same outcome. These components have no standalone registration or public commercial approval journey.
4. **Preserve history.** Reuse the first Customer or Guarantor relationship on later qualifying sales. Record each guarantee separately. An approved non-CNIC correction advances the Person version. The establishing event and earlier participations remain historical. A profile read shows current details and cannot reconstruct an earlier full profile.

## Review evidence and open decisions

See the [technical register](https://github.com/1-ahsan/OmniLend/blob/development-v2/docs/person-management/implementation-issues.md) for PM-01 through PM-07 and their evidence. Operator access to full preparation data is implemented. The intended disclosure boundary remains unresolved (PM-02). A relationship summary is informational. Concurrent establishment could yield a mixed view (PM-07, prospective). No inconsistent response was reproduced.

## Before commercial approval

Require a fresh authorized manager, the correct branch and buyer, distinct participants, current reviewed profiles and no pending correction. Recheck [draft exposure](https://github.com/1-ahsan/OmniLend/blob/development-v2/docs/organization-policies/technical/module-integration.md#sale-draft-participation) and decide how obligations replace draft counts without double counting. Commit approved sale evidence, relationships, participations and audit together or abandon them together. Decide what verification evidence and historical profile information must be retained. A formatted CNIC or established role is not proof of identity.
