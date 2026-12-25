Question	Layer
Is it a business rule or core concept?	            Domain
Is it an application operation or workflow?	        Application
Does it communicate with an external technology?	Infrastructure
Does it handle HTTP requests and responses?	        Presentation

## Pending Person corrections during branch closure

The tenant Owner must retain branch:update for PATCH /api/branch/:id/inactive or branch:delete for DELETE /api/branch/:id. Existing financial, inventory and employee restrictions apply. Deletion sets deleted_at and preserves history.

After existing prechecks, the branch transaction locks affected Persons in UUID order, then pending requests, and withdraws only that branch's proposals. Each request records the Owner, resolution timestamp and incremented version. Payload deletion, redacted person.correction_auto_withdrawn events, branch changes, branch audit and existing notifications commit together. A failure restores pending requests and payloads. Reactivation never reopens them. There are no correction-specific notifications.
