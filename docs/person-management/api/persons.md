# Persons — HTTP API

[Common contract](../README.md#http-contract) · [Grant matrix](../technical/authorization-rbac.md) · [Router](../../../services/api/src/modules/identity/person/presentation/person-routes.js) · [Controller](../../../services/api/src/modules/identity/person/presentation/PersonController.js)

| Method and path | Route permission | Successful result |
| --- | --- | --- |
| `GET /api/persons` | `person:search` | Masked directory page |
| `POST /api/persons/search` | `person:search` | Masked prefix search page |
| `POST /api/persons/lookup` | `person:lookup` | Masked exact match or null |
| `GET /api/persons/:id` | `person:view` | Masked profile with version or authorized sensitive profile |
| `GET /api/persons/:id/relationships` | `person:view_relationships` | Customer and permitted Guarantor relationships |

## Discovery

GET query allows `page`, `limit` and `relationship`. Name belongs in POST search JSON. The POST body must be an object and permits those three fields plus `name`. Unknown fields fail with 400. Omitted or blank name browses all. Name is a string up to 150 UTF-16 units before trimming without NUL. Matching is case-insensitive literal prefix, ordered by lowercase name then ID. No substring or CNIC search is performed here.

[Paging](../../../services/api/src/modules/identity/person/application/usecases/SearchPersons.js) accepts positive numbers or decimal strings of one to six digits, without leading zeros. Defaults are page 1 and limit 20, maximum limit 50. Use `relationship` equal to `customer` or `guarantor` to require the corresponding established role and view grant. No filter returns all permanent people in the tenant. Draft-only identities are absent.

Example POST search and response

```json
{"name":"Example","page":1,"limit":20,"relationship":"customer"}
```

```json
{"data":[{"id":"10000000-0000-4000-8000-000000000001","name":"Example Person","phone":"***0000","cnic":"*****-*******-*"}],"page":1,"limit":20}
```

There is no total. [Lookup](../../../services/api/src/modules/identity/person/application/usecases/LookupPerson.js) accepts exactly one CNIC string. Example using a synthetic format fixture

```json
{"cnic":"00000-0000000-0"}
```

A hit returns the same four masked fields as one search row in `data`. A miss returns `{"data":null}`. [Normalization](../technical/business-rules.md#canonical-identity) does not verify identity evidence.

## Profile and relationships

The profile path accepts only an omitted query or `?sensitive=true`. Even `sensitive=false` fails with 400. Default adds `version` to the masked row. [Sensitive access](../../../services/api/src/modules/identity/person/application/services/PersonService.js#L72) adds a separate grant and scope test. The response has `id`, `name`, `version`, normalized CNIC, full phone, `alternatePhone`, `fatherName`, `address`, `email`, `income`, `occupation`, `livingSituation`, `educationLevel` and `maritalStatus`. Optional values can be null. No verification flag is returned. A manager without a matching establishment branch can receive 403 before the Person is read.

[Relationships](../../../services/api/src/modules/identity/person/application/usecases/GetPersonRelationships.js) use the Person ID, require `customer:view` as well and consume no query options. Example with a visible Customer and no established Guarantor

```json
{"data":{"personId":"10000000-0000-4000-8000-000000000001","customer":{"id":"20000000-0000-4000-8000-000000000002","establishedAt":"2030-01-01T00:00:00.000Z"},"guarantor":null}}
```

Customer can be null. [Guarantor visibility](guarantors.md) distinguishes an omitted property from a visible null result.

## Correction boundary

Two [correction operations](../../../services/api/src/modules/identity/person/CORRECTIONS.md) also use this router. Both require `person:view`. Detailed correction contracts belong to the correction module.

| Method and path | Route permission | Additional behavior |
| --- | --- | --- |
| `GET /api/persons/:id/correction-status` | `person_correction:status` | Person ID and version, `hasPendingCorrection` and its inverse `saleApprovalEligible`. This checks only the correction prerequisite. |
| `GET /api/persons/:id/correction-preparation` | `person_correction:prepare_sensitive` | Operator with correction create authority receives the audited current full profile for preparation. |
