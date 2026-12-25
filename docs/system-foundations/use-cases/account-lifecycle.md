# BE-SF2 — Account lifecycle use cases

OmniLend is the system boundary. See [requests and permissions](../api/account-lifecycle.md) and [matching sequences](../diagrams/system-sequence/account-lifecycle.drawio). For paired PATCH actions, the owner uses /api/manager/:id for managers. Owners and authorized same-branch managers use /api/employees/:id for operators. Append the named action.

## BE-SF2-01 · Provision a tenant owner

**Actor** Platform admin\
**Precondition** The platform session has tenant:create and registration data is unique.

1. Platform admin → OmniLend — POST /api/tenant with registration.
2. OmniLend → Platform admin — 201 • Tenant and owner credential.

**Alternative** 403 for missing authority. Provisioning failure rolls back tenant creation.\
**Postcondition** The owner must replace the issued password.

## BE-SF2-02 · Provision a manager

**Actor** Tenant owner\
**Precondition** The owner has manager and employee creation grants.

1. Tenant owner → OmniLend — POST /api/manager with name and login email.
2. OmniLend → Tenant owner — 201 • Manager and temporary credential.

**Alternative** A duplicate or policy conflict prevents creation.\
**Postcondition** The manager has a linked account, possibly unassigned.

## BE-SF2-03 · Provision an operator

**Actor** Owner or manager\
**Precondition** Employee and operator creation are authorized for the active branch.

1. Owner or manager → OmniLend — POST /api/employees with operator profile.
2. OmniLend → Owner or manager — 201 • Employee and temporary credential.

**Alternative** An out-of-scope assignment fails. Non-login jobs do not receive credentials.\
**Postcondition** The linked operator must replace the temporary password.

## BE-SF2-04 · Reset a password

**Actor** Authorized issuer\
**Precondition** The target has active employment and an active login. Only owners reset managers.

1. Authorized issuer → OmniLend — PATCH the target reset-password route with {}.
2. OmniLend → Authorized issuer — 200 • New temporary credential and expiry.

**Alternative** 403 for missing grants or scope. A locked account cannot be reset.\
**Postcondition** Former credentials are invalid and owner notification is requested.

## BE-SF2-05 · Deactivate a login

**Actor** Authorized issuer\
**Precondition** The target is active and the issuer holds the applicable deactivation grants.

1. Authorized issuer → OmniLend — PATCH the target deactivate route with {}.
2. OmniLend → Authorized issuer — 200 • Updated employment summary.

**Alternative** An unauthorized manager or incompatible transition is refused.\
**Postcondition** The linked active account becomes inactive and prior sessions fail.

## BE-SF2-06 · Reactivate a login

**Actor** Authorized issuer\
**Precondition** Inactive employment can resume under current policies and grants.

1. Authorized issuer → OmniLend — PATCH the target reactivate route with {}.
2. OmniLend → Authorized issuer — 200 • Updated summary, credential if provisioned.

**Alternative** A locked account or policy conflict blocks restoration.\
**Postcondition** An existing inactive login resumes subject to eligibility. A newly provisioned login requires replacement.
