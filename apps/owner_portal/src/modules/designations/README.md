# Employee designation selection

Use `DesignationSelector` with `branchId`, `context`, a controlled `selected` designation record, `onSelect(record)`, `onValidatedIdChange(idOrNull)` and optional `disabled`. Keep the selected record visible when validation fails. Disable submission while the verified ID is null or differs from the selected ID.

Before submitting, await `validateDesignationSelection({ branchId, context, selected }, signal)` from `designationEligibility.js`. Use only the returned ID. Stop on failure or if the form context changed while awaiting it. The backend still enforces scope, permissions and salary policy.

- `employee` covers active non-login designations.
- `operator` allows only the login-enabled system designation DATA_OPERATOR.
- Both require a verified active branch. The selector combines tenant-wide and matching branch records. Each scope has its own page cursor.
- Managers use automatic BRANCH_MANAGER resolution, including when unassigned. Do not use this picker in manager forms.

## Backend discrepancy

At backend revision `298e62f`, owner lifecycle operations can reactivate a custom designation linked to an inactive or soft-deleted branch. Employee assignment independently requires an active, non-deleted branch. Active designation status alone cannot establish eligibility. A failed branch read does not establish deletion.

A future backend review should decide whether to require an available branch for reactivation. Until then the portal allows lifecycle changes with a warning and excludes unverified or unavailable branches from selection.
