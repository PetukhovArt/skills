# CI setup handoff

Project, product, approved scope, branch, revision and evidence links

Decisions, reasons, owner approvals, baseline file, filters and outstanding questions

Replace the illustrative rows with observed data before handoff.

| Measure | Before | Target | Observed | Source, sample size and limits |
|---|---|---|---|---|
| Time to verdict (example) | 12 min | 3 min | 2 min 48 s | Median of five matched scratch changes |
| Red verdicts unrelated to the change | | | | Inspected logs / all red verdicts |
| Trunk red until green | | | | Matching series and open incidents |
| Runner time | | | | |
| Required checks and coverage | | | | |
| Recurring review themes automated / identified | | | | |

Keep comparable observations separate from estimates. Mark missing evidence and omit unrelated rows.

| Change or probe | Expected | Status and observed result | Evidence | Owner and next action |
|---|---|---|---|---|
| Required tests (example) | Fail then pass | Verified | Scratch runs 41 and 42 | Complete |

## Test suite audit

Record the suites inventoried, cases inspected versus total, selection method and gaps. Separate setup and collection from test execution, and runner cost from verdict time. State when there are no supported changes.

| Test or fixture and location | Behavior and cost | Proposed action and approval | Surviving protection and fault replay | Measured result |
|---|---|---|---|---|
| Expiry check (example) | Reject expired tokens, timing unknown | Replace broad exception check, pending | Expiry-specific assertion must catch a bypass | Pending |

Record the combined verification result and any agreed prevention rule. Omit this section for Sentinel-only setup.

## Handoff

- Health card link, metrics and reasons, approved thresholds and proof of updates
- Legacy findings, comparison base and proof that new debt fails
- Sentinel scope, trigger, runtime, authority, escalation, recovery and restart proof
- Status, logs, stop, reconfiguration and rollback instructions
- Outstanding maintainer requests and exact verification steps
