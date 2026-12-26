# Designations — reconstructed use cases

[Design map](../README.md#design-map) · [Actors](../diagrams/use-case/designations.drawio) · [System sequences](../diagrams/system-sequence/designations.drawio) · [Activities](../diagrams/activity/designations.drawio) · [States](../diagrams/state-machine/designations.drawio)

## Business rules

[Common conditions](../README.md#business-boundary) and [time rules](../README.md#shared-time-rules) apply to every scenario.

Only Branch Manager and Data Operator system titles support login. A custom title never grants account access. [Employee assignment](../../organization-management/use-cases/employee-management.md) requires an active title valid for the assignment. A title cannot change scope or be deleted.

Names are compared within their scope after normalization, spacing and case differences are accounted for. Inactive names remain reserved. System titles cannot be renamed or retired. A custom title cannot be moved between scopes.

## Operation traceability

[Technical reference](https://github.com/1-ahsan/OmniLend/blob/development-v2/docs/organization-policies/api/designations.md) · Base `/api/organization-policies/designations`

| Operation relative to base | Scenario |
| --- | --- |
| `GET /` | [BE-OP1-01](#be-op1-01) |
| `GET /:id` | [BE-OP1-01](#be-op1-01) |
| `POST /` | [BE-OP1-02](#be-op1-02) |
| `PUT /:id` | [BE-OP1-02](#be-op1-02) |
| `PATCH /:id/deactivate` | [BE-OP1-03](#be-op1-03) |
| `PATCH /:id/reactivate` | [BE-OP1-03](#be-op1-03) |

<a id="be-op1-01"></a>

## BE-OP1-01 · Find a suitable designation

**Actor** Tenant owner or Manager

**Precondition** A staffing decision needs a title.

**Main flow**

1. **Initiator** — Search by name, scope or availability.
2. **OmniLend** — Match visible organization and branch titles.
3. **OmniLend** — Show matching titles and their eligibility.

**Alternatives** Select a result for its full details. An unassigned manager sees organization titles only.

**Exceptions** A hidden or missing title cannot be opened.

**Postcondition** The reader knows which titles are available.

<a id="be-op1-02"></a>

## BE-OP1-02 · Define a custom designation

**Actor** Tenant owner or Assigned manager

**Precondition** The intended scope is available.

**Main flow**

1. **Initiator** — Submit a new title and scope.
2. **OmniLend** — Check authority, reserved names and local uniqueness.
3. **OmniLend** — Confirm the active custom title.

**Alternatives** Rename an editable title within its original scope. An unchanged name has no effect. A manager supplies only the name and uses the assigned branch.

**Exceptions** System edits, duplicate or reserved names and missing owner recipients for manager changes prevent publication.

**Postcondition** The scoped title is available under its accepted name.

<a id="be-op1-03"></a>

## BE-OP1-03 · Control assignment availability

**Actor** Tenant owner or Assigned manager

**Precondition** A visible custom title exists.

**Main flow**

1. **Initiator** — Select a title to deactivate.
2. **OmniLend** — Check active employees and edit rights.
3. **OmniLend** — Confirm the title is inactive.

**Alternatives** Reactivate to permit new assignments. Repeating the current status makes no change.

**Exceptions** An active employee dependency prevents deactivation. A manager cannot change a global title.

**Postcondition** History and name reservation survive either change.
