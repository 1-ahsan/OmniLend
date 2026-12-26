# BE-SS1 — Personal inbox use cases

[Design map](../README.md#design-map) · [System sequence diagrams](../diagrams/system-sequence/notifications.drawio)

## Who can act

The **Recipient** is the signed-in person to whom OmniLend delivered the notification. Every action requires a valid ordinary session, an active account and current authorization to use the personal inbox. A session restricted to password replacement cannot open the inbox.

OmniLend checks the recipient, account type and tenant on every action. A platform administrator uses a separate personal platform inbox. Owners and managers cannot switch to a tenant-wide inbox, a branch inbox or another person’s inbox. A change of branch alone does not transfer earlier notifications.

<a id="be-ss1-01"></a>

## BE-SS1-01 · Browse my inbox

**Actor** Recipient

**Trigger** The recipient wants to review notices or find an earlier one.

**Precondition** The recipient may access their own inbox.

1. The recipient opens the inbox and may choose unread notices, read notices or both. Without a filter, both appear.
2. OmniLend shows the matching notices in pages, newest first. The recipient can move between pages or change the filter.

**Alternative** If nothing matches, OmniLend shows an empty result. Invalid browsing choices must be corrected.

**Postcondition** Browsing leaves every notice’s read status and first read time unchanged.

<a id="be-ss1-02"></a>

## BE-SS1-02 · Check my unread count

**Actor** Recipient

**Trigger** The recipient wants to know how many notices still need attention.

**Precondition** The recipient may access their own inbox.

1. The recipient asks for the unread count.
2. OmniLend counts only that recipient’s unread notices. The inbox badge shows the count at that moment.

**Alternative** The count is zero if there are no unread notices. If authorization is missing, OmniLend refuses access without disclosing a count.

**Postcondition** Checking the count does not mark any notice as read.

<a id="be-ss1-03"></a>

## BE-SS1-03 · Mark one notification read

**Actor** Recipient

**Trigger** The recipient wants to acknowledge a particular notice.

**Precondition** The recipient may access their inbox and has selected a notification.

1. The recipient asks to mark the selected notice as read.
2. OmniLend checks that the notice belongs to this inbox, marks it as read and confirms the notice and its first read time.

**Alternative** Repeating the action preserves the original read time. An invalid reference must be corrected. A missing notice and a notice outside the recipient’s scope produce the same unavailable result, protecting other recipients’ privacy.

**Postcondition** Only the selected notice is marked as read. All other notices keep their previous status.

<a id="be-ss1-04"></a>

## BE-SS1-04 · Mark all notifications read

**Actor** Recipient

**Trigger** The recipient wants to clear the unread count for the whole personal inbox.

**Precondition** The recipient may access their own inbox.

1. The recipient asks to mark all notifications as read.
2. OmniLend marks the unread notices in that inbox as read and reports how many changed. The action covers the inbox beyond the page being viewed.

**Alternative** If none are unread, the action succeeds with zero changes. An invalid or expired session prevents the action.

**Postcondition** Existing read times are preserved. Later deliveries may remain unread. No other recipient’s inbox changes.
