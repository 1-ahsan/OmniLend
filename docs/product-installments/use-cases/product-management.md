# Product Management — reconstructed use cases

[Design map](../README.md#design-map) · [Actors](../diagrams/use-case/product-management.drawio) · [System sequences](../diagrams/system-sequence/product-management.drawio) · [Activities](../diagrams/activity/product-management.drawio) · [States](../diagrams/state-machine/product-management.drawio)

## Business rules

[Common conditions](../README.md#business-boundary) apply to every scenario.

A product is shared throughout one organization. Its identity survives changes of name, company, model or description. Identical labels can refer to different entries. Model attributes are flexible key/value descriptions. There is no managed category catalogue, unique model rule, price or stock balance on the product itself.

[Purchase processing](../../procurement-inventory/use-cases/purchases.md) checks active products, including at approval. Withdrawing a product can block a pending purchase. [Serialized inventory](../../procurement-inventory/use-cases/inventory.md) and [transfers](../../procurement-inventory/use-cases/stock-transfers.md) retain their own records. A product can be active with no available units. [Plan creation](installment-plans.md#be-pi2-02) requires an active parent.

## Operation traceability

[Technical reference](https://github.com/1-ahsan/OmniLend/blob/development-v2/docs/product-installments/api/products.md)

| HTTP operation | Scenario |
| --- | --- |
| `GET /api/product` | [BE-PI1-01](#be-pi1-01) |
| `GET /api/product/:id` | [BE-PI1-01](#be-pi1-01) |
| `POST /api/product` | [BE-PI1-02](#be-pi1-02) |
| `PUT /api/product/:id` | [BE-PI1-03](#be-pi1-03) |
| `DELETE /api/product/:id` | [BE-PI1-04](#be-pi1-04) |

<a id="be-pi1-01"></a>

## BE-PI1-01 · Identify a catalogue entry

**Actor** Tenant owner or Manager or Data operator

**Precondition** The reader can view the tenant catalogue.

**Main flow**

1. **Initiator** — Search by name, company or model and choose availability.
2. **OmniLend** — Match the requested text and availability within the organization.
3. **OmniLend** — Show the matching entries.

**Alternatives** Open one entry to inspect its attributes and current availability. Without a status filter both active and inactive products appear. No matches yield an empty list.

**Exceptions** A missing or foreign entry cannot be opened.

**Postcondition** The reader can distinguish similarly named products without changing them.

<a id="be-pi1-02"></a>

## BE-PI1-02 · Register a product

**Actor** Tenant owner or Manager or Data operator

**Precondition** The initiator has permission to add a shared product.

**Main flow**

1. **Initiator** — Provide a name and optional model details.
2. **OmniLend** — Check the name, descriptive fields and attribute set.
3. **OmniLend** — Confirm the new active product.

**Alternatives** Supply an inactive initial state to defer availability. Company, model, description and attributes can be omitted.

**Exceptions** A blank name, invalid attributes or invalid availability prevents creation.

**Postcondition** The new entry has its own identity. It has no stock or plan merely because it was created.

<a id="be-pi1-03"></a>

## BE-PI1-03 · Revise details or availability

**Actor** Tenant owner or Manager

**Precondition** The owner or manager can edit the chosen product.

**Main flow**

1. **Initiator** — Submit the desired fields or change availability.
2. **OmniLend** — Check the supplied fields and preserve omitted details.
3. **OmniLend** — Confirm the revised catalogue entry.

**Alternatives** Deactivate to withdraw the product or reactivate a retained entry. Supplying a new attribute set replaces the whole set. Descriptive labels can change even when referenced.

**Exceptions** An unavailable product, invalid value or absence of recognized changes prevents the edit.

**Postcondition** The same product identity remains visible to the organization. The change neither moves inventory nor reprices earlier lines.

<a id="be-pi1-04"></a>

## BE-PI1-04 · Retire a product

**Actor** Tenant owner or Manager

**Precondition** A product has been selected for removal.

**Main flow**

1. **Initiator** — Request removal of the selected entry.
2. **OmniLend** — Check all branches for dependent records.
3. **OmniLend** — Confirm deletion if unused or deactivation if referenced.

**Alternatives** Any plan, sale or purchase line, branch balance even at zero, serialized unit, return unit or transfer item retains the product as inactive. A later request can remove it if dependencies disappear.

**Exceptions** An absent entry or an additional restrictive reference can prevent removal.

**Postcondition** Physical removal has no restore action. Deactivation preserves the entry and all references.
