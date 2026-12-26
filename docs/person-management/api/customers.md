# Customers — HTTP API and internal establishment

[Common contract](../README.md#http-contract) · [Router](../../../services/api/src/modules/identity/customer/presentation/customer-routes.js) · [Wiring](../../../services/api/src/modules/identity/customer/customer.module.js)

| Method and path | Route permission | Successful result |
| --- | --- | --- |
| `GET /api/customers/:id` | `customer:view` | Established relationship and current masked Person |

Use the Customer UUID from [Person relationships](persons.md#profile-and-relationships). No body or query options are consumed. [Customer lookup](../../../services/api/src/modules/identity/customer/infrastructure/PostgresCustomerRepository.js#L9) joins the establishing sale by tenant, sale and customer. Missing or foreign Customer gives 404. An existing Customer also requires `person:view` for [the nested read](../../../services/api/src/modules/identity/customer/application/usecases/GetCustomerById.js). The controller never forwards sensitive options.

```json
{"data":{"id":"20000000-0000-4000-8000-000000000002","establishedAt":"2030-01-01T00:00:00.000Z","person":{"id":"10000000-0000-4000-8000-000000000001","name":"Example Person","phone":"***0000","cnic":"*****-*******-*","version":1}}}
```

The establishment timestamp is historical. The name, phone suffix and version come from the current approved Person. Browse using the Person directory with `relationship=customer`. No separate customer directory, profile writer or independent CNIC exists.

## Internal approval contract

[CustomerService.forSaleApproval](../../../services/api/src/modules/identity/customer/application/services/CustomerService.js#L16) takes an authenticated manager actor, [resolution input](../technical/business-rules.md#permanent-resolution), proposed sale UUID and a transaction client. It returns `{personId, customerId}`. Reuse preserves the original Customer. A first establishment inserts its actor, branch and sale evidence and records `customer.established`. The sale must be written before commit in the same transaction. See [approval ordering](../technical/module-integration.md#approval-contract) and the [052 cutover notes](../../../services/api/src/modules/identity/customer/README.md).
