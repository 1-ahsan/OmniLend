# Guarantors — relationship access and internal approval

[Person API](persons.md) · [Scope](../technical/authorization-rbac.md) · [Module wiring](../../../services/api/src/modules/identity/guarantor/guarantor.module.js)

There is no mounted Guarantor router. Browse permanent people with `relationship=guarantor`. Open the Person relationships resource using the Person UUID. The profile belongs to Person. Holding a guarantee alone does not authorize ordinary sensitive access for a manager.

## Relationship result

[Projection](../../../services/api/src/modules/identity/guarantor/guarantor-relationships.js) omits `guarantor` if the actor lacks `guarantor:view`. A permitted reader sees null if the role is absent. Otherwise the object includes `id` and `establishedAt`. With `guarantor:history`, owners see all tenant participations and managers see only their assigned branch. [History](../../../services/api/src/modules/identity/guarantor/infrastructure/PostgresGuarantorRepository.js#L15) sorts by approval time then ID. An empty visible list is possible even for an established Guarantor. Operators receive no history.

Example relationship response for a visible guarantee

```json
{"data":{"personId":"10000000-0000-4000-8000-000000000003","customer":null,"guarantor":{"id":"30000000-0000-4000-8000-000000000003","establishedAt":"2030-01-02T00:00:00.000Z","participations":[{"saleId":"40000000-0000-4000-8000-000000000004","branchId":"50000000-0000-4000-8000-000000000005","approvedAt":"2030-01-02T00:00:00.000Z"}]}}}
```

## Internal approval contract

[GuarantorService.forSaleApproval](../../../services/api/src/modules/identity/guarantor/application/services/GuarantorService.js#L10) takes the manager actor, an array of resolution inputs, proposed sale ID, resolved Customer ID and caller transaction. It adds `guarantor:establish` to the [approval requirements](../technical/module-integration.md#approval-contract). An empty array is accepted with a resolved buyer. No minimum or maximum guarantor count is set here.

[Establishment](../../../services/api/src/modules/identity/guarantor/application/usecases/EstablishGuarantees.js) resolves the buyer's Person, then each proposed guarantor. A missing buyer, buyer included as guarantor, repeated Person or duplicate participation gives 409. Existing guarantor relationships are reused. New ones record their first sale. Each approved participation records the buyer Customer, sale, branch, manager user and time. The returned array contains `{personId, guarantorId}` pairs. Any failure requires the caller to roll back all work. A saved provisional participant does not create this history.
