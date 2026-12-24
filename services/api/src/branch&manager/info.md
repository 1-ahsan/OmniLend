Question	Layer
Is it a business rule or core concept?	            Domain
Is it an application operation or workflow?	        Application
Does it communicate with an external technology?	Infrastructure
Does it handle HTTP requests and responses?	        Presentation

## Pending Person corrections during branch closure

The tenant Owner must retain branch:update for PATCH /api/branch/:id/inactive or branch:delete for DELETE /api/branch/:id. Existing financial, inventory and employee restrictions apply. Deletion sets deleted_at and preserves history.

After existing prechecks, the branch transaction locks affected Persons in UUID order, then pending requests, and withdraws only that branch's proposals. Each request records the Owner, resolution timestamp and incremented version. Payload deletion, redacted person.correction_auto_withdrawn events, branch changes, branch audit and existing notifications commit together. A failure restores pending requests and payloads. Reactivation never reopens them. There are no correction-specific notifications.

## Confirmation before branch deletion

Before sending DELETE /api/branch/:id, obtain explicit confirmation that all saved drafts for this branch will be permanently discarded, including provisional profiles, request receipts and draft-specific audit history. This releases those participation slots. A previously successful create request no longer has a replay receipt after discard. The existing request format and optional reason are unchanged. No general Owner draft discard permission is granted.

All existing branch deletion restrictions apply. The tenant and branch locks cover correction withdrawal, draft deletion, branch mutation, centralized audit and notifications. Any failure rolls back the entire transaction. The branch.deleted audit metadata includes discardedDrafts as a count only. Permanent identities, other branches, financial history and tenant draft numbering are preserved.

PATCH /api/branch/:id/inactive retains all saved drafts and their participation. PATCH /api/branch/:id/active restores normal access for authorized actors.
