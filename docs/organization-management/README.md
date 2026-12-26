# Organization Management design

This is an independent reconstruction of OmniLend business behavior at `development-v2` revision `b02ca17`, using the accompanying technical guides through migration 056. It describes the implemented service capability. Some actions have no complete portal workflow. It does not revise the original Layer 1 academic designs or authorize proposed changes.

## Historical traceability

| Date | Git author | Evidence |
| --- | --- | --- |
| 2026-09-05 | Ahsan Abbas | `6e8d6f2` established the repository structure. |
| 2026-10-03 | Ahsan Abbas | `a1dc0b0` added the [Layer 1 diagram](../saas-admin/saas-admin-usecase-drawio.drawio) and `302a7e8` added the [descriptive use cases](../saas-admin/saas-admin-discriptedUsecases.docx). |
| 2026-10-07 | Ahsan Abbas | `88e3407` published the revised [Layer 1 requirements](../requirements/User%20Level%20Requirements%20Layer-1.pdf). |
| 2026-10-28 | 1-ahsan | `002a8bf` added the [context, container and component diagrams](../architecture/). |
| 2026-12-26 | 1-ahsan | `fe9cbb7` reconstructed organization scenarios from implementation. The [tenant crosswalk](use-cases/tenant-management.md#layer-1-crosswalk) distinguishes refinements from original scope. |

## Business boundary

OmniLend manages organizations, locations, staff, eligibility and scheduled placement. Administrators enter business decisions. OmniLend checks authority and current business conditions, records the resulting changes and reports outcomes. Recording a subscription payment does not collect money. Pay decisions do not run payroll.

| Participant | Goals and limits |
| --- | --- |
| Platform admin | Register and supervise tenants, manage access and record subscription renewals. This authority alone does not administer staff. |
| Tenant owner | Manage locations, managers, staff and transfers within the owner’s organization. |
| Authorized branch manager | Act as staff administrator only for non-manager employees of the manager’s own active branch. |
| Staff administrator | Shared actor label for the owner and the authorized branch manager within those limits. It is not a separate account role. |
| Employee or owner receiving a login | Receive a temporary credential through the authorized issuer and [replace it before ordinary use](../system-foundations/use-cases/authentication.md#be-sf1-02). |
| Effective time | Triggers evaluation of a pending transfer. The owner reviews the outcome. No person needs to start the move at midnight. |

**Common conditions.** Human initiators need an ordinary authenticated session and authority for the action, including any associated login action. Tenant work requires an eligible active or trial organization. Cross-organization records are unavailable. An unassigned manager cannot administer a branch. Current eligibility can change between viewing and acting.

**Outcome guarantee.** Refusal leaves the requested business change unapplied. A failed scheduled move can still have a recorded failure outcome. Related history, access changes and required audit evidence succeed together or the change is abandoned. Reading information does not alter its business state. Deliver newly issued credentials once. Never place passwords in business history.

## Design map

Each editable Draw.io collection uses one actor and goal diagram and one state machine per area. The system sequence and activity files have one named tab per scenario. In the sequences, arrows into OmniLend are external requests and the dashed replies show alternative observable outcomes. The scheduled move sequence shows the owner reviewing a time-triggered result. Activity notes describe variations on the main decision.

| Area | Specification | Actors and goals | Business activities | Lifecycle |
| --- | --- | --- | --- | --- |
| Tenant Management | [Use cases](use-cases/tenant-management.md) | [Goals](diagrams/use-case/tenant-management.drawio) | [Activities](diagrams/activity/tenant-management.drawio) | [States](diagrams/state-machine/tenant-management.drawio) |
| Branch Management | [Use cases](use-cases/branch-management.md) | [Goals](diagrams/use-case/branch-management.drawio) | [Activities](diagrams/activity/branch-management.drawio) | [States](diagrams/state-machine/branch-management.drawio) |
| Manager Management | [Use cases](use-cases/manager-management.md) | [Goals](diagrams/use-case/manager-management.drawio) | [Activities](diagrams/activity/manager-management.drawio) | [States](diagrams/state-machine/manager-management.drawio) |
| Employee Management | [Use cases](use-cases/employee-management.md) | [Goals](diagrams/use-case/employee-management.drawio) | [Activities](diagrams/activity/employee-management.drawio) | [States](diagrams/state-machine/employee-management.drawio) |
| Employee Transfers | [Use cases](use-cases/employee-transfers.md) | [Goals](diagrams/use-case/employee-transfers.drawio) | [Activities](diagrams/activity/employee-transfers.drawio) | [States](diagrams/state-machine/employee-transfers.drawio) |

## Scenario traceability

Use the same page number in both linked files. The use case oval and page title carry the full scenario ID.

| Scenario | Goal | Actor or trigger | System sequence | Activity | Page |
| --- | --- | --- | --- | --- | ---: |
| [BE-OM1-01](use-cases/tenant-management.md#be-om1-01) | Review the tenant portfolio | Platform admin | [SSD](diagrams/system-sequence/tenant-management.drawio) | [Activity](diagrams/activity/tenant-management.drawio) | 1 |
| [BE-OM1-02](use-cases/tenant-management.md#be-om1-02) | Register an organization | Platform admin | [SSD](diagrams/system-sequence/tenant-management.drawio) | [Activity](diagrams/activity/tenant-management.drawio) | 2 |
| [BE-OM1-03](use-cases/tenant-management.md#be-om1-03) | Amend a tenant profile | Platform admin | [SSD](diagrams/system-sequence/tenant-management.drawio) | [Activity](diagrams/activity/tenant-management.drawio) | 3 |
| [BE-OM1-04](use-cases/tenant-management.md#be-om1-04) | Suspend tenant access | Platform admin | [SSD](diagrams/system-sequence/tenant-management.drawio) | [Activity](diagrams/activity/tenant-management.drawio) | 4 |
| [BE-OM1-05](use-cases/tenant-management.md#be-om1-05) | Activate a suspended tenant | Platform admin | [SSD](diagrams/system-sequence/tenant-management.drawio) | [Activity](diagrams/activity/tenant-management.drawio) | 5 |
| [BE-OM1-06](use-cases/tenant-management.md#be-om1-06) | Retire a suspended tenant | Platform admin | [SSD](diagrams/system-sequence/tenant-management.drawio) | [Activity](diagrams/activity/tenant-management.drawio) | 6 |
| [BE-OM1-07](use-cases/tenant-management.md#be-om1-07) | Record a subscription payment | Platform admin | [SSD](diagrams/system-sequence/tenant-management.drawio) | [Activity](diagrams/activity/tenant-management.drawio) | 7 |
| [BE-OM2-01](use-cases/branch-management.md#be-om2-01) | Review branches and staffing | Tenant owner | [SSD](diagrams/system-sequence/branch-management.drawio) | [Activity](diagrams/activity/branch-management.drawio) | 1 |
| [BE-OM2-02](use-cases/branch-management.md#be-om2-02) | Open a branch | Tenant owner | [SSD](diagrams/system-sequence/branch-management.drawio) | [Activity](diagrams/activity/branch-management.drawio) | 2 |
| [BE-OM2-03](use-cases/branch-management.md#be-om2-03) | Correct a branch profile | Tenant owner | [SSD](diagrams/system-sequence/branch-management.drawio) | [Activity](diagrams/activity/branch-management.drawio) | 3 |
| [BE-OM2-04](use-cases/branch-management.md#be-om2-04) | Deactivate a branch | Tenant owner | [SSD](diagrams/system-sequence/branch-management.drawio) | [Activity](diagrams/activity/branch-management.drawio) | 4 |
| [BE-OM2-05](use-cases/branch-management.md#be-om2-05) | Reactivate a branch | Tenant owner | [SSD](diagrams/system-sequence/branch-management.drawio) | [Activity](diagrams/activity/branch-management.drawio) | 5 |
| [BE-OM2-06](use-cases/branch-management.md#be-om2-06) | Remove a branch from service | Tenant owner | [SSD](diagrams/system-sequence/branch-management.drawio) | [Activity](diagrams/activity/branch-management.drawio) | 6 |
| [BE-OM3-01](use-cases/manager-management.md#be-om3-01) | Review manager coverage | Tenant owner | [SSD](diagrams/system-sequence/manager-management.drawio) | [Activity](diagrams/activity/manager-management.drawio) | 1 |
| [BE-OM3-02](use-cases/manager-management.md#be-om3-02) | Register a manager | Tenant owner | [SSD](diagrams/system-sequence/manager-management.drawio) | [Activity](diagrams/activity/manager-management.drawio) | 2 |
| [BE-OM3-03](use-cases/manager-management.md#be-om3-03) | Correct manager details | Tenant owner | [SSD](diagrams/system-sequence/manager-management.drawio) | [Activity](diagrams/activity/manager-management.drawio) | 3 |
| [BE-OM3-04](use-cases/manager-management.md#be-om3-04) | Place an unassigned manager | Tenant owner | [SSD](diagrams/system-sequence/manager-management.drawio) | [Activity](diagrams/activity/manager-management.drawio) | 4 |
| [BE-OM4-01](use-cases/employee-management.md#be-om4-01) | Find and inspect an employee | Staff administrator | [SSD](diagrams/system-sequence/employee-management.drawio) | [Activity](diagrams/activity/employee-management.drawio) | 1 |
| [BE-OM4-02](use-cases/employee-management.md#be-om4-02) | Register an employee | Staff administrator | [SSD](diagrams/system-sequence/employee-management.drawio) | [Activity](diagrams/activity/employee-management.drawio) | 2 |
| [BE-OM4-03](use-cases/employee-management.md#be-om4-03) | Correct an employee profile | Staff administrator | [SSD](diagrams/system-sequence/employee-management.drawio) | [Activity](diagrams/activity/employee-management.drawio) | 3 |
| [BE-OM4-04](use-cases/employee-management.md#be-om4-04) | Adjust salary | Staff administrator | [SSD](diagrams/system-sequence/employee-management.drawio) | [Activity](diagrams/activity/employee-management.drawio) | 4 |
| [BE-OM4-05](use-cases/employee-management.md#be-om4-05) | Change an employee designation | Staff administrator | [SSD](diagrams/system-sequence/employee-management.drawio) | [Activity](diagrams/activity/employee-management.drawio) | 5 |
| [BE-OM4-06](use-cases/employee-management.md#be-om4-06) | Resolve an unknown designation | Tenant owner | [SSD](diagrams/system-sequence/employee-management.drawio) | [Activity](diagrams/activity/employee-management.drawio) | 6 |
| [BE-OM4-07](use-cases/employee-management.md#be-om4-07) | Deactivate employment | Staff administrator | [SSD](diagrams/system-sequence/employee-management.drawio) | [Activity](diagrams/activity/employee-management.drawio) | 7 |
| [BE-OM4-08](use-cases/employee-management.md#be-om4-08) | Reactivate employment | Staff administrator | [SSD](diagrams/system-sequence/employee-management.drawio) | [Activity](diagrams/activity/employee-management.drawio) | 8 |
| [BE-OM4-09](use-cases/employee-management.md#be-om4-09) | Terminate employment | Staff administrator | [SSD](diagrams/system-sequence/employee-management.drawio) | [Activity](diagrams/activity/employee-management.drawio) | 9 |
| [BE-OM4-10](use-cases/employee-management.md#be-om4-10) | Rehire a former employee | Tenant owner | [SSD](diagrams/system-sequence/employee-management.drawio) | [Activity](diagrams/activity/employee-management.drawio) | 10 |
| [BE-OM4-11](use-cases/employee-management.md#be-om4-11) | Review employment history | Staff administrator | [SSD](diagrams/system-sequence/employee-management.drawio) | [Activity](diagrams/activity/employee-management.drawio) | 11 |
| [BE-OM5-01](use-cases/employee-transfers.md#be-om5-01) | Schedule a branch transfer | Tenant owner | [SSD](diagrams/system-sequence/employee-transfers.drawio) | [Activity](diagrams/activity/employee-transfers.drawio) | 1 |
| [BE-OM5-02](use-cases/employee-transfers.md#be-om5-02) | Review transfer outcomes | Tenant owner | [SSD](diagrams/system-sequence/employee-transfers.drawio) | [Activity](diagrams/activity/employee-transfers.drawio) | 2 |
| [BE-OM5-03](use-cases/employee-transfers.md#be-om5-03) | Cancel a pending move | Tenant owner | [SSD](diagrams/system-sequence/employee-transfers.drawio) | [Activity](diagrams/activity/employee-transfers.drawio) | 3 |
| [BE-OM5-04](use-cases/employee-transfers.md#be-om5-04) | Apply a scheduled move | Time event | [SSD](diagrams/system-sequence/employee-transfers.drawio) | [Activity](diagrams/activity/employee-transfers.drawio) | 4 |

## Shared scenarios and coverage

| Area | Implemented operations accounted for | Scenario coverage |
| --- | ---: | --- |
| Tenants | 9 | Directory, profile and overview share BE-OM1-01. BE-OM1-02 through BE-OM1-07 cover registration, editing, suspension, activation, removal and payment. |
| Branches | 7 | Directory, profile and overview share BE-OM2-01. Creation, editing and removal each have a goal. Deactivation and reactivation share one operation. |
| Managers | 7 | Two reads share BE-OM3-01. BE-OM3-02 and BE-OM3-03 cover onboarding and editing. Employment deactivation and return use BE-OM4-07 and BE-OM4-08. Reset uses BE-SF2-04. |
| Employees including transfers | 20 | Two reads share BE-OM4-01. BE-OM4-02 through BE-OM4-10 cover nine changes. Four histories share BE-OM4-11. Reset uses BE-SF2-04. Initial placement uses BE-OM3-04. Scheduling, review and cancellation use BE-OM5-01 through BE-OM5-03. BE-OM5-04 occurs automatically. |

[Provision an owner](../system-foundations/use-cases/account-lifecycle.md#be-sf2-01), [provision a manager](../system-foundations/use-cases/account-lifecycle.md#be-sf2-02) and [provision an operator](../system-foundations/use-cases/account-lifecycle.md#be-sf2-03) supply the account outcomes of registration. [Reset a password](../system-foundations/use-cases/account-lifecycle.md#be-sf2-04) serves managers and operators. [Deactivate a login](../system-foundations/use-cases/account-lifecycle.md#be-sf2-05) and [reactivate a login](../system-foundations/use-cases/account-lifecycle.md#be-sf2-06) explain access effects. Manager-specific deactivation and reactivation do not collect a reason. A manager’s assignment can remain unchanged when employment ends.

## Evidence and open decisions

The [technical index](https://github.com/1-ahsan/OmniLend/blob/development-v2/docs/organization-management/README.md), [operation matrix](https://github.com/1-ahsan/OmniLend/blob/development-v2/docs/organization-management/technical/authorization-rbac.md) and [issue register](https://github.com/1-ahsan/OmniLend/blob/development-v2/docs/organization-management/implementation-issues.md) are maintained on `development-v2`.

- **Authority.** Owners administer managers. [Manager coordination](https://github.com/1-ahsan/OmniLend/blob/development-v2/services/api/src/modules/organization-management/manager/application/usecases/manager/UpdateManager.js) and [employee actions](https://github.com/1-ahsan/OmniLend/blob/development-v2/services/api/src/modules/organization-management/employee/application/usecases/EmployeeOperation.js) check different combinations of grants. Whether a customized manager restriction must apply to employee views and edits remains open under OM-E01.
- **Closure and return.** [Branch removal](https://github.com/1-ahsan/OmniLend/blob/development-v2/services/api/src/modules/organization-management/branch/application/usecases/branches/SoftDeleteBranch.js) discards drafts and withdraws corrections. Improved confirmation is proposed under OM-B02. OM-E03 and OM-E04 describe gaps in returning inactive staff from removed locations and rehiring managers through the portal. No automatic relocation or restoration is assumed.
- **Timing.** [Transfer decisions](https://github.com/1-ahsan/OmniLend/blob/development-v2/services/api/src/modules/organization-management/employee/application/usecases/Transfers.js) distinguish effective time from completion. Delayed pay attribution and the midnight request boundary remain unverified under OM-E02 and OM-E05. Cash settlement enforcement is a future dependency. It is not a current transfer condition.
- **Retention.** [Tenant removal](https://github.com/1-ahsan/OmniLend/blob/development-v2/services/api/src/modules/organization-management/tenant/application/usecases/softDeleteTenant.js) retains records and revokes sessions. [Payment recording](https://github.com/1-ahsan/OmniLend/blob/development-v2/services/api/src/modules/organization-management/tenant/application/usecases/UpdateTenantPayment.js) supports matching retries for available tenants. Neither workflow authorizes reversal or restoration.
