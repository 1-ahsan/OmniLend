# Customer and Guarantor relationships — reconstructed use cases

[Design map](../README.md#design-map) · [Actors](../diagrams/use-case/relationships.drawio) · [System sequences](../diagrams/system-sequence/relationships.drawio) · [Activities](../diagrams/activity/relationships.drawio) · [States](../diagrams/state-machine/relationships.drawio)

## Business rules

[Common conditions](../README.md#business-boundary) apply to every scenario.

Customer and Guarantor are independent roles of the [same permanent Person](person-identity.md). Each role is established at most once per Person in an organization. A Person may be the buyer in one sale and guarantee a different buyer in another. A buyer cannot guarantee the same sale. A Guarantor role is distinct from the individual approved participations.

Use a Person reference to inspect roles. Use a Customer reference to open the Customer record. Guarantor discovery uses the [filtered directory](person-identity.md#be-pm1-01) and the relationship summary. No standalone Guarantor resource exists.

## Operation traceability

[Technical reference](https://github.com/1-ahsan/OmniLend/blob/development-v2/docs/person-management/api/persons.md) · [Customers](https://github.com/1-ahsan/OmniLend/blob/development-v2/docs/person-management/api/customers.md) · [Guarantors](https://github.com/1-ahsan/OmniLend/blob/development-v2/docs/person-management/api/guarantors.md)

| HTTP operation | Route permission | Scenario |
| --- | --- | --- |
| `GET /api/persons/:id/relationships` | `person:view_relationships` | [BE-PM2-01](#be-pm2-01) |
| `GET /api/customers/:id` | `customer:view` | [BE-PM2-02](#be-pm2-02) |

<a id="be-pm2-01"></a>

## BE-PM2-01 · Review established relationships

**Actor** Tenant owner or Assigned manager or Data operator

**Precondition** The reader has person:view_relationships and customer:view for the tenant.

**Main flow**

1. **Initiator** — Request established roles for a selected Person.
2. **OmniLend** — Check which roles and participation history may be shown.
3. **OmniLend** — Show Customer status and permitted Guarantor information.

**Alternatives** A missing Customer is reported as absent. Without guarantor:view the Guarantor result is omitted. With it an absent role is explicit. With guarantor:history an owner sees all tenant participations and a manager sees only the assigned branch. Operators receive no history.

**Exceptions** A missing or foreign Person or lack of either mandatory grant prevents the summary.

**Postcondition** Role references and establishment times can be used for follow-up. Empty visible history does not disprove the role.

<a id="be-pm2-02"></a>

## BE-PM2-02 · Open an established Customer

**Actor** Tenant owner or Assigned manager or Data operator

**Precondition** The reader has customer:view and person:view and a Customer reference.

**Main flow**

1. **Initiator** — Select a Customer by relationship reference.
2. **OmniLend** — Check tenant ownership and the establishing sale link.
3. **OmniLend** — Show establishment time and the current masked Person.

**Alternatives** A reader in another eligible branch sees the same Customer. To request full details use the separate [profile scenario](person-identity.md#be-pm1-03) with the Person reference.

**Exceptions** A missing link, unknown Customer or foreign record is unavailable. Missing profile authority prevents the nested read.

**Postcondition** The original establishment is preserved. The displayed name and phone suffix can reflect a later approved correction.
