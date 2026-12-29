# CI setup handoff

Project, product, approved scope, branch, revision and evidence links

Baseline file, filters and current phase. Replace illustrative rows with observed data.

## Decisions

Keep one current row per decision. Link the evidence instead of maintaining separate decision lists in experiment notes. Record the next question number and topic here when pausing.

| Question and scope | Status | Answer and limit of approval | Evidence or next action |
|---|---|---|---|
| Q1, request speed (example) | Selected | Median under 3 min from pipeline creation to verdict across all requests | Include setup, builds and broad changes |
| Q2, import checker (example) | Probe complete | Compare tools only | Q3, decide whether to switch after comparing rule coverage |
| Q4, unit tests on requests (example) | Revisit | Previously selected affected tests | Five matched requests with all tests had a median wait of 2 min 35 s. |
| Q5, Health metrics (example) | Open | No selection yet | Return to the card preview after Q6 |
| Q6, reminder about regression tests (example) | Declined | Omit the reminder | Resume Q5 |

Record the delivery method, target branch, request limit and existing request if any. Track approval and cleanup of temporary requests and branches. Map every approved change to a verification step and a rollback action. List external work and its owner separately. Record plan approval with revision and authorized actions. Mark superseded choices so they cannot trigger work.

## Measurements

| Measure | Before | Target | Observed | Source, sample size and limits |
|---|---|---|---|---|
| Time to verdict (example) | 12 min | 3 min | 2 min 48 s | Median of five matched scratch changes |
| Red verdicts unrelated to the change | | | | Inspected logs / all red verdicts |
| Trunk red until green | | | | Matching series and open incidents |
| Runner time | | | | |
| Required checks and coverage | | | | |
| Recurring review themes automated / identified | | | | |
| Historical replays completed / planned | | | | Pending, inconclusive, unrelated failures and held-out results |
| Distinct incidents detected before merge / confirmed in scope | | | | History window, replay evidence, misses and gaps |
| Distinct incidents blocked by verified merge gates / confirmed in scope | | | | Branch policy, status evidence, bypasses and pending requests |
| Regression tests verified against the original defect | | | | Track recurrence protection separately from first detection |

Keep comparable observations separate from estimates. Mark missing evidence and omit unrelated rows.

| Change or probe | Expected | Status and observed result | Evidence | Owner and next action |
|---|---|---|---|---|
| Required tests (example) | Fail then pass | Verified | Scratch runs 41 and 42 | Complete |

## Evidence for decisions

Record sources inspected, scope, missing access and unanswered questions. Link duplicate reports to a single incident.

| Policy, review theme or incident | Failure and affected scope | Existing or proposed protection | Trigger and proof | Remaining risk |
|---|---|---|---|---|
| Duplicate submission (example) | Retrying a request creates two records | Integration test | Required on service changes, fails before fix and passes after | Concurrent retries untested |

- Map each publishing trigger to its product version, required jobs, build inputs, destination and evidence of delivery.
- For each slow tool record the trigger, files and rule families checked, matched timings, verified replacements, gaps and fallback. Separate local hook time from CI verdict time.
- For grouped Health rows list each rule by name, the behavior it checks, evidence and agreed effect on the verdict or score. Reconcile group counts with the list and flag unapproved rules separately.
- For scoped checks record the failing consumer, restored control, broad fallback and comparison cost.
- Separate local or isolated trials from representative pipeline measurements. Record conditions, sample size, changed assumptions and any decision to revisit.

## Test suite audit

Record the suites inventoried, cases inspected versus total, selection method and gaps. Separate setup and collection from test execution, and runner cost from verdict time. State when there are no supported changes.

| Test or fixture and location | Behavior and cost | Proposed action and approval | Surviving protection and fault replay | Measured result |
|---|---|---|---|---|
| Expiry check (example) | Reject expired tokens, timing unknown | Replace broad exception check, pending | Expiry-specific assertion must catch a bypass | Pending |

Record the combined verification result and any agreed prevention rule. Omit this section for Sentinel-only setup.

## Handoff

- Health card link, metrics and reasons, approved thresholds and proof of updates
- Legacy findings, comparison base and proof that new debt fails
- Sentinel scope, trigger, host, unattended identity, authorized publisher, escalation recipient, destination, delivery proof, recovery and restart proof
- Status, logs, stop, reconfiguration and rollback instructions
- Outstanding maintainer requests and exact verification steps
