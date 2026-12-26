# Organization Policies design

Independent reconstruction of OmniLend behavior from development-v2 revision `18d774b` and the accompanying [technical guides](https://github.com/1-ahsan/OmniLend/blob/development-v2/docs/organization-policies/README.md). These designs leave the original academic material intact. They describe service capabilities, including actions without a dedicated portal screen.

## Business boundary

A tenant owner chooses organization rules. OmniLend checks authority and business conditions, maintains their history and determines which terms apply. Employee placement, payroll disbursement and sale approval are separate decisions. A policy lookup makes no reservation. Passage of time changes applicability without a new owner action.

| Actor | Authority within the organization |
| --- | --- |
| Tenant owner | Review all families, administer terms and inspect history where offered. |
| Manager | Review visible titles, pay, incentives and current calendar information. Without assignment only organization-wide scope is available. |
| Assigned manager | Also review the assigned branch ceiling and maintain custom titles in that active branch. |
| Data operator | Review current attendance and live holidays from today forward. |

All scenarios require an [authenticated session](../system-foundations/use-cases/authentication.md), an active or trial organization and the specific action grant. Staff need active employment and any assigned branch must be active. Managers cannot choose a different branch for title maintenance. Other organizations remain outside the boundary. Actor lists show alternatives. Each interaction needs one initiator.

Successful changes retain required audit evidence and related notifications together. Changed branch titles maintained by managers require an eligible owner to notify. A refusal or failed change leaves business state unchanged. A read never changes coverage. A repeat with no change need not generate another event.

## Shared time rules

Coverage includes the start and excludes the end. An open end has no scheduled expiry. Within a single scope or bonus family, surviving periods cannot overlap. A gap can expose inherited terms. A stored list can be empty even when effective defaults exist. Date-only salary starts use midnight in the zone applying on the chosen date. Explicit instants identify a particular time. Attendance, holiday and bonus decisions use business dates.

For salary, capacity and attendance resets the owner can explain the decision and preserve future terms by default or cancel them. A repeat in the same mode reports no change. A different mode on the completed reset conflicts. Bonus reset follows its own family rules. Retiring a policy preserves history.

## Design map

Use the scenario identifier to locate the corresponding system sequence and activity page. The family actor and state pages cite the same identifiers. State diagrams track the subject named in the heading. Some read scenarios only observe a state. The operation tables are traceability references to the [technical contract](https://github.com/1-ahsan/OmniLend/blob/development-v2/docs/organization-policies/README.md#http-contract).

| Specification and diagrams | Scenarios | Operations |
| --- | --- | ---: |
| [Designations](use-cases/designations.md) | BE-OP1-01 through BE-OP1-03 | 6 |
| [Salary ranges](use-cases/salary-policies.md) | BE-OP2-01 through BE-OP2-03 | 7 |
| [Manager capacity](use-cases/manager-limits.md) | BE-OP3-01 through BE-OP3-03 | 7 |
| [Attendance schedules](use-cases/attendance-policies.md) | BE-OP4-01 through BE-OP4-03 | 7 |
| [Holidays](use-cases/holidays.md) | BE-OP5-01 through BE-OP5-03 | 4 |
| [Bonus terms](use-cases/bonus-policies.md) | BE-OP6-01 through BE-OP6-03 | 8 |
| [Participation limits](use-cases/participation-limits.md) | BE-OP7-01 through BE-OP7-02 | 4 |

## Review evidence and open questions

The [implementation register](https://github.com/1-ahsan/OmniLend/blob/development-v2/docs/organization-policies/implementation-issues.md) maintains evidence, severity and verification status. The following questions are outside the approved business rules.

| Scenario | Open question |
| --- | --- |
| BE-OP1-02 · OP-01 | Can a request already in progress apply to a newly assigned branch after session revocation? |
| BE-OP2-02 · OP-02 | How should the portal show the applicable timezone when a future schedule changes it? |
| BE-OP2-01 and BE-OP3-01 · OP-03 | Which boundary inputs should be rejected consistently across policy dates and instants? |
| BE-OP4-02 · OP-04 | Should first publication prevent revisiting an earlier business date across timezones? |

[Sale Draft](https://github.com/1-ahsan/OmniLend/blob/development-v2/services/api/src/modules/sales/sale-draft/README.md) consumes the participation rules. A dedicated portal editor and future financial approval journeys are outside the reconstructed scenarios.
