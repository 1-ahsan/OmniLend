# Bonus terms — reconstructed use cases

[Design map](../README.md#design-map) · [Actors](../diagrams/use-case/bonus-policies.drawio) · [System sequences](../diagrams/system-sequence/bonus-policies.drawio) · [Activities](../diagrams/activity/bonus-policies.drawio) · [States](../diagrams/state-machine/bonus-policies.drawio)

## Business rules

[Common conditions](../README.md#business-boundary) and [time rules](../README.md#shared-time-rules) apply to every scenario.

All applicable bonus families can coexist for one designation. No applicable family yields an empty set. A qualifying amount below the optional threshold earns zero under the calculation rule. Otherwise apply the fixed amount or percentage and round half up once to cents. Configuration does not post earnings or run payroll.

Choose sales, recovery, target achievement or other. Supply exactly one positive fixed amount or a positive percentage up to 100% with at most four decimal places. The optional minimum is inclusive and nonnegative. At a minimum of 100.00 and a rate of 2.5%, 99.99 yields zero and 100.20 yields 2.51.

## Operation traceability

[Technical reference](https://github.com/1-ahsan/OmniLend/blob/development-v2/docs/organization-policies/api/bonus-policies.md) · Base `/api/organization-policies/bonus-policies`

| Operation relative to base | Scenario |
| --- | --- |
| `GET /` | [BE-OP6-01](#be-op6-01) |
| `GET /:id` | [BE-OP6-01](#be-op6-01) |
| `GET /applicable/:designationId` | [BE-OP6-01](#be-op6-01) |
| `GET /effective` | [BE-OP6-01](#be-op6-01) |
| `POST /` | [BE-OP6-02](#be-op6-02) |
| `PUT /:id` | [BE-OP6-02](#be-op6-02) |
| `PATCH /:id/discontinue` | [BE-OP6-03](#be-op6-03) |
| `PATCH /:id/reset` | [BE-OP6-03](#be-op6-03) |

<a id="be-op6-01"></a>

## BE-OP6-01 · Find applicable incentives

**Actor** Tenant owner or Manager

**Precondition** A visible designation is known.

**Main flow**

1. **Initiator** — Ask which bonuses apply to a designation.
2. **OmniLend** — Select matching families for the business date.
3. **OmniLend** — Show all eligible terms or an empty result.

**Alternatives** Browse versions and inspect one. Owners may examine history or another date. Managers see only visible title links.

**Exceptions** Hidden designations and restricted historical requests cannot be used.

**Postcondition** The reader can assess eligibility without issuing an award.

<a id="be-op6-02"></a>

## BE-OP6-02 · Publish incentive terms

**Actor** Tenant owner

**Precondition** At least one active designation is available.

**Main flow**

1. **Initiator** — Submit covered titles, rate, category and dates.
2. **OmniLend** — Check eligibility, calculation terms and periods.
3. **OmniLend** — Confirm the version and its coverage.

**Alternatives** Start a new family today or later. Replace within a family after today and the prior start. An omitted end normally inherits the previous end except at its exact boundary.

**Exceptions** Reject duplicate titles, inactive associated branches, overlapping family periods or incompatible rates.

**Postcondition** The version applies to its linked titles during the agreed period.

<a id="be-op6-03"></a>

## BE-OP6-03 · End incentive coverage

**Actor** Tenant owner

**Precondition** The owner identifies the version and family.

**Main flow**

1. **Initiator** — Choose when to discontinue the latest version.
2. **OmniLend** — Check the proposed end against today and the start.
3. **OmniLend** — Confirm the shortened coverage.

**Alternatives** Default to tomorrow or the future start for an unstarted version. Family reset ends current coverage tomorrow, preserving future versions unless cancellation is chosen. Selecting a future version for reset requires cancellation.

**Exceptions** Retroactive discontinuation and attempts to shorten a protected discontinued version fail.

**Postcondition** History remains available. Reset of an expired selection leaves coverage unchanged.
