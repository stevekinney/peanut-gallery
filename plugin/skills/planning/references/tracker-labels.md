# Finding labels

During grooming RDY also requires one Risk value from `trivial`, `routine` or `one-way door`. COR requires its Work Type. Backlog intake uses the type mapping below.

Use the repository’s documented tracker team. These are the Lost Gradient execution teams and their active work-type values. The connector accepts the label name. Other workspaces use their own short, owner-verified mapping.

| Team | Group | Defect | Other work types |
| --- | --- | --- | --- |
| COR | Work Type | `type:bug` | `type:feature`, `type:chore`, `type:release`, `type:adoption` |
| RDY | Type | `bug` | `feature`, `maintenance`, `refactor`, `documentation` |

COR also has a `type:decision` label. Take owner choices to the owner directly. RDY uses its own Type group for findings even when the workspace exposes inherited Work Type labels. On an unknown-label rejection, refresh just the affected team's labels once, identify the active replacement in the same group and reuse it for the batch. Hold an ambiguous replacement for the coordinator.
