# Shared Services design

## Design map

[Personal inbox scenarios](use-cases/notifications.md) · [Recipient use case diagram](diagrams/use-case/notifications.drawio) · [System sequence diagrams](diagrams/system-sequence/notifications.drawio)

A business event, such as a staff password reset or a change to participation limits, can trigger a notification. The business area responsible for the event selects eligible recipients. Performing the action does not automatically make someone a recipient.

Each recipient gets a separate unread notice. Reading one copy leaves other recipients’ copies unchanged. The same personal access rules apply when browsing, counting or marking notices as read.

## Scenario traceability

The actor in all four scenarios is the **Recipient**. Open the sequence diagram and select the tab with the matching scenario ID.

| Scenario | Goal | Sequence page | Outcome |
| --- | --- | --- | --- |
| [BE-SS1-01](use-cases/notifications.md#be-ss1-01) | Browse my inbox | [1](diagrams/system-sequence/notifications.drawio) | Browsing preserves read status. |
| [BE-SS1-02](use-cases/notifications.md#be-ss1-02) | Check my unread count | [2](diagrams/system-sequence/notifications.drawio) | The badge shows the count at that moment. |
| [BE-SS1-03](use-cases/notifications.md#be-ss1-03) | Mark one notification read | [3](diagrams/system-sequence/notifications.drawio) | Other notices keep their status. A retry preserves the first read time. |
| [BE-SS1-04](use-cases/notifications.md#be-ss1-04) | Mark all notifications read | [4](diagrams/system-sequence/notifications.drawio) | Existing read times stay unchanged. Later notices may remain unread. |
