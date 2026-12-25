# BE-SF1 — Authentication use cases

OmniLend is the system boundary. See [requests and permissions](../api/authentication.md) and [matching sequences](../diagrams/system-sequence/authentication.drawio). Use the session purpose returned by login.

## BE-SF1-01 · Sign in

**Actor** Account holder\
**Precondition** An eligible account has a current password.

1. Account holder → OmniLend — POST /api/auth/login with email and password.
2. OmniLend → Account holder — 200 • Token, identity and permissions.

**Alternative** 401 for failed credentials or eligibility. Temporary credentials yield a restricted token and empty permissions.\
**Postcondition** The client knows the permitted next action.

## BE-SF1-02 · Replace a temporary password

**Actor** Account holder\
**Precondition** A restricted token and temporary password period are current.

1. Account holder → OmniLend — POST /api/auth/replace-password with newPassword.
2. OmniLend → Account holder — 200 • Ordinary token and permissions.

**Alternative** 400 for weak or reused input. An expired session requires sign-in or reset.\
**Postcondition** Replacement is cleared and prior tokens fail the version check.

## BE-SF1-03 · Change a password

**Actor** Account holder\
**Precondition** An ordinary session is active.

1. Account holder → OmniLend — POST /api/auth/change-password with both passwords.
2. OmniLend → Account holder — 200 • Rotated token and permissions.

**Alternative** 401 if the current password or session recheck fails.\
**Postcondition** The new hash and audit event commit together.

## BE-SF1-04 · Read my profile

**Actor** Account holder\
**Precondition** An ordinary session is active.

1. Account holder → OmniLend — GET /api/auth/me with Bearer token.
2. OmniLend → Account holder — 200 • Role-specific profile and permissions.

**Alternative** 401 if the employee session no longer matches.\
**Postcondition** The client can refresh its view without changing credentials.
