# BE-SF2 — Account lifecycle use cases

[Design map](../README.md#design-map) · [System sequence diagrams](../diagrams/system-sequence/account-lifecycle.drawio)

Account administration requires an ordinary session. The issuer needs authority for both the employment action and the corresponding account action. An owner acts only within the owner’s tenant. An authorized branch manager can act on operators in the manager’s own active branch. Only the tenant owner may administer the accounts of branch managers.

## Decisions that affect access

- Employment, account status, password replacement and session validity are separate. Ending a session does not deactivate an account. A locked account cannot sign in, and these actions do not unlock it.
- Deactivation and termination withdraw access. Terminated staff need rehire. Reactivation applies to inactive employment and checks designation, salary and applicable manager capacity.
- The authorized issuer receives each temporary password and its expiry once. The password cannot be retrieved later. The recipient must [replace it](authentication.md#be-sf1-02) before ordinary work. An expired temporary password can be reset for an eligible active login.
- Keep an audit history of security-sensitive changes without recording passwords. Manager account changes and operator resets request notification of eligible tenant owners.

<a id="be-sf2-01"></a>

## BE-SF2-01 · Provision a tenant owner

**Actor** Platform admin

**Precondition** The platform administrator can register tenants and the registration details are unique.

1. Provide the business and owner registration details.
2. OmniLend registers the tenant, creates the owner account using the tenant email and provides the initial temporary password to the issuer.

**Alternative** Missing authority or conflicting registration details prevent registration. If account creation fails, no tenant is created.

**Postcondition** The owner must replace the temporary password before ordinary use.

<a id="be-sf2-02"></a>

## BE-SF2-02 · Provision a manager

**Actor** Tenant owner

**Precondition** The owner may create both manager and employee records.

1. Provide the manager’s name, login email and employment details, including a branch if assigned.
2. OmniLend checks policy, creates the manager profile and linked account, and issues a temporary password.

**Alternative** Duplicate details, missing authority or a salary or branch capacity conflict prevent creation.

**Postcondition** The manager may be unassigned and must replace the temporary password.

<a id="be-sf2-03"></a>

## BE-SF2-03 · Provision an operator

**Actor** Owner or manager

**Precondition** Employee and operator creation are authorized for the active branch.

1. Supply the employee’s profile, login email, operator designation and branch.
2. OmniLend checks the assignment, designation and salary, then creates the employee and issues a temporary password for the linked operator account.

**Alternative** An assignment outside the issuer’s scope or an ineligible branch is refused. A job without sign-in privileges does not receive a password.

**Postcondition** The operator must replace the temporary password before ordinary work.

<a id="be-sf2-04"></a>

## BE-SF2-04 · Reset a password

**Actor** Authorized issuer

**Precondition** Employment and the linked login are active. Only owners may reset managers’ passwords.

1. Select the eligible employee and request a password reset.
2. OmniLend rechecks authority, issues a new temporary password and expiry, and requests owner notification.

**Alternative** Missing authority, an out-of-scope employee or a locked account prevents reset. A reset cannot unlock an account.

**Postcondition** The previous password and sessions no longer work. Replacement is required.

<a id="be-sf2-05"></a>

## BE-SF2-05 · Deactivate a login

**Actor** Authorized issuer

**Precondition** The employee is active and the issuer may deactivate employment and the linked login.

1. Select the staff member and request deactivation.
2. OmniLend deactivates employment and reports the updated employment status.

**Alternative** An unauthorized manager or incompatible status change is refused. A login that is already inactive or locked keeps its status.

**Postcondition** An active linked account becomes inactive. Previous sessions no longer work.

<a id="be-sf2-06"></a>

## BE-SF2-06 · Reactivate a login

**Actor** Authorized issuer

**Precondition** The issuer may restore inactive employment under current policies.

1. Request reactivation of the eligible staff member.
2. OmniLend checks eligibility and restores employment. It reactivates an eligible existing login or issues a temporary password if a new login is needed and authorized.

**Alternative** A locked account, missing authority or policy conflict prevents restoration. Terminated staff need rehire. Creating a missing operator login requires operator creation authority.

**Postcondition** An existing login keeps its password and expiry. A new login requires replacement.
