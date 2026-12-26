# System Foundations design

OmniLend verifies the account holder’s identity, checks what the person may do and restricts access to the appropriate tenant and branch. A temporary password permits only replacement. An ordinary session allows the holder to request actions within current authority.

## Design map

| Area | Scenarios | Actors and goals | Activities |
| --- | --- | --- | --- |
| Authentication | [Account holder actions](use-cases/authentication.md) | [Authentication](diagrams/use-case/authentication.drawio) | [Sign in](diagrams/activity/authentication.drawio) · [Check authority](diagrams/activity/authorization.drawio) |
| Account lifecycle | [Provisioning and access changes](use-cases/account-lifecycle.md) | [Account administration](diagrams/use-case/account-lifecycle.drawio) | [Reset a staff password](diagrams/activity/account-lifecycle.drawio) |

The [lifecycle diagram](diagrams/state-machine/account-lifecycle.drawio) has three pages. **Account status** covers deactivation and restoration. **Password replacement** shows when a temporary credential must change. **Employment eligibility** distinguishes reactivation from rehire.

## How the flows connect

- An authorized issuer provisions an account or resets a password. The recipient signs in and replaces the temporary password before requesting a profile or doing ordinary work.
- A password change requires the current password. A staff reset instead requires an authorized issuer. Both end prior sessions.
- A signed-in manager may be unassigned. Managing operators still requires an active assignment to their branch. The authorization activity applies whenever an action requires specific authority.

## Scenario traceability

Select the system sequence diagram and open the page with the matching scenario ID. Numbers follow the tab order in each file.

| Scenario | Goal | Actor | System sequence diagram | Page |
| --- | --- | --- | --- | ---: |
| [BE-SF1-01](use-cases/authentication.md#be-sf1-01) | Sign in | Account holder | [Authentication](diagrams/system-sequence/authentication.drawio) | 1 |
| [BE-SF1-02](use-cases/authentication.md#be-sf1-02) | Replace a temporary password | Account holder | [Authentication](diagrams/system-sequence/authentication.drawio) | 2 |
| [BE-SF1-03](use-cases/authentication.md#be-sf1-03) | Change a password | Account holder | [Authentication](diagrams/system-sequence/authentication.drawio) | 3 |
| [BE-SF1-04](use-cases/authentication.md#be-sf1-04) | Read my profile | Account holder | [Authentication](diagrams/system-sequence/authentication.drawio) | 4 |
| [BE-SF2-01](use-cases/account-lifecycle.md#be-sf2-01) | Provision a tenant owner | Platform admin | [Account lifecycle](diagrams/system-sequence/account-lifecycle.drawio) | 1 |
| [BE-SF2-02](use-cases/account-lifecycle.md#be-sf2-02) | Provision a manager | Tenant owner | [Account lifecycle](diagrams/system-sequence/account-lifecycle.drawio) | 2 |
| [BE-SF2-03](use-cases/account-lifecycle.md#be-sf2-03) | Provision an operator | Owner or manager | [Account lifecycle](diagrams/system-sequence/account-lifecycle.drawio) | 3 |
| [BE-SF2-04](use-cases/account-lifecycle.md#be-sf2-04) | Reset a password | Authorized issuer | [Account lifecycle](diagrams/system-sequence/account-lifecycle.drawio) | 4 |
| [BE-SF2-05](use-cases/account-lifecycle.md#be-sf2-05) | Deactivate a login | Authorized issuer | [Account lifecycle](diagrams/system-sequence/account-lifecycle.drawio) | 5 |
| [BE-SF2-06](use-cases/account-lifecycle.md#be-sf2-06) | Reactivate a login | Authorized issuer | [Account lifecycle](diagrams/system-sequence/account-lifecycle.drawio) | 6 |
