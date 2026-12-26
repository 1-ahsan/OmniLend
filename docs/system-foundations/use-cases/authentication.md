# BE-SF1 — Authentication use cases

[Design map](../README.md#design-map) · [System sequence diagrams](../diagrams/system-sequence/authentication.drawio)

OmniLend verifies identity before granting access to protected work. The same checks apply across business areas. Sign-in itself requires no prior session. Platform administrators act outside a tenant. Owners and staff act within their own tenant.

## Eligibility and privacy

- Access requires an active account with the correct role. Inactive, locked or deleted accounts cannot sign in. A refusal must not reveal whether an email is registered or why an account is unavailable.
- A tenant must be active or on trial and must not have been deleted. Owners sign in as owners without a staff assignment.
- Staff need active employment and the matching active, login-eligible designation in the same tenant. A data operator needs an assigned branch. A branch manager may be unassigned but cannot exercise same-branch authority while unassigned.
- An assigned branch must be active, in the same tenant and not deleted. A pending staff transfer blocks access from its effective time, even if the move is still being processed.
- OmniLend checks continued eligibility on protected actions. Access depends on current authority, the purpose of the session and the scope of the requested work. A previous list of permissions cannot authorize a later action.

## Password rules

A new password must differ from the current one, meet the length limits and contain a letter plus a number, punctuation mark or symbol. OmniLend checks both the minimum length and the maximum permitted size before accepting a password. OmniLend never displays the stored password. Only the authorized issuer sees a newly issued temporary password, once. Signing in with it does not consume it.

<a id="be-sf1-01"></a>

## BE-SF1-01 · Sign in

**Actor** Account holder

**Precondition** An eligible account has a current password.

1. Enter the account email and password.
2. OmniLend verifies the credentials and eligibility, records the last sign-in and confirms identity and current permissions.

**Alternative** Correct missing or invalid input. Wrong credentials and ineligible accounts receive the same refusal. If replacement is required, the holder may only replace the password and receives no ordinary permissions.

**Postcondition** The holder has ordinary access or may only replace the password.

<a id="be-sf1-02"></a>

## BE-SF1-02 · Replace a temporary password

**Actor** Account holder

**Precondition** The restricted session and temporary password are both still valid.

1. Choose a new password for the account.
2. OmniLend checks the account again, records the replacement and grants an ordinary session with current permissions.

**Alternative** Choose another password if it is weak or repeats the current password. If only the session expired, sign in again. If the temporary password expired, a reset is needed. An ordinary session cannot perform replacement.

**Postcondition** The replacement requirement ends. Earlier sessions no longer work.

<a id="be-sf1-03"></a>

## BE-SF1-03 · Change a password

**Actor** Account holder

**Precondition** The holder has an ordinary session.

1. Provide the current password and choose a different password.
2. OmniLend verifies the current password and continued eligibility, records the change and confirms the holder’s current permissions in a new session.

**Alternative** A wrong current password, invalid session or failed eligibility check prevents the change. A weak or repeated password must be revised. A restricted session allows replacement only.

**Postcondition** The change and its audit record succeed together. Prior sessions no longer work.

<a id="be-sf1-04"></a>

## BE-SF1-04 · Read my profile

**Actor** Account holder

**Precondition** The holder has an ordinary session.

1. Ask to view the signed-in account’s own profile.
2. OmniLend confirms eligibility and shows role-specific details and current permissions.

**Alternative** Access is refused if the session is invalid, restricted or no longer matches the staff member’s employment or assignment.

**Postcondition** The holder sees current profile information. Credentials remain unchanged.
