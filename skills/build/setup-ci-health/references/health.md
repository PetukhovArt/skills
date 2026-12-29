# Health on each pull or merge request

Ship one updating card for every request in a CI rollout, including targeted edits. Use the existing pipeline or the lane runner. Keep the score advisory unless the owner explicitly approves a minimum. A green score never overrides a failed required job.

## Choose metrics from evidence

Start with applicable base signals such as required tests, type errors, new violations, duplicated code and changed-line coverage. Add project-specific signals derived from actual invariants, review themes and regressions. For example, a client with lazy loading can measure entry bundle growth. A schema service might block incompatible changes and measure the number of untested migrations. Avoid scoring the same finding twice.

For each candidate record its evidence, purpose, scope, command, unit, expected author action and either a blocking condition or good, bad and weight. Agree on the set. If a necessary rule has no tool, [build and prove it](checks.md#review-work). When evidence is missing, show the gap and how to measure it. Never invent a number or a project-specific rule.

Before requesting approval, preview the card in the interview. Show each row, its trigger and its effect on the verdict or score. Separate a failing job from an enforced merge block. Use the selected renderer when available. Label sample data and mark pending calibration instead of guessing deductions.

Keep proposed rows outside the agreed preview or mark them inline as proposed and exclude them from the total. Show what an addition would change separately. Approval of the layout leaves new checks, weights and gates undecided.

Name checks by the failure they detect. Replace labels like "custom rules" with concrete names such as "leaked subscriptions". Start with one compact line per check or metric. Put timing, scope and scoring details behind each line. For a large set, group rules by behavior and enforcement, show the count and link or expand the exact rule list. Keep failures visible with the rule, location and corrective action.

A request to simplify the card changes presentation only. Preserve each rule's trigger, blocking status, weight and thresholds. When grouping by topic, use one summary per topic with findings first and the rule list below. For mixed groups show required failures and scored deductions separately. Sum existing deductions once. Combining raw counts or averaging ratings can change the total. Compare verdicts and scores on the same inputs before and after the layout change. Ask separately about any policy change and about starting implementation.

Separate required checks, scored metrics and unscored trials even within one group. With the bundled runner a trial uses `report: true` without `metric`. Show a failing and a passing example when the distinction matters. Verify the proposed format is supported before promising it.

Before calling a result repeatable, rerun with the same base, revision, toolchain, configuration and relevant environment. Compare selected files, findings, verdict and points, ignoring timing and output order. Test suspected sources of variation such as locale or cache state separately. State which inputs were controlled and what varied. Static analysis alone gives no guarantee of identical results.

Map [project evidence](checks.md#project-evidence) to existing protection, proposed gates, advisory metrics or manual review. Explain significant omissions. A historical prevention rate belongs in the setup report unless it gives the author an action on this change.

Name the proposed metrics in the question and options. When the choice concerns one addition, ask about that addition alone. For example, "Should the request card flag new duplicate code alongside lint findings and import cycle growth?" Keep an unmeasured candidate in a trial until its value and false positives are known.

For bug fixes, look for evidence that a check detects the original failure. A commit prefix and file list cannot establish coverage. An existing test may fail before the fix and pass after it without a test edit. An unrelated test edit can satisfy a file filter while the defect goes unchecked. Never deduct points or block on these signals alone.

When coverage is unclear, offer a choice such as "Should the card ask how the author verified the fix, or stay unchanged?" A note leaves the score and merge eligibility unchanged. If a separate metric reduces the score, name that effect and whether it can trip an approved minimum. Show a numeric deduction only when calculated from the proposed scoring rules.

## Scoring

`lanes.mjs` computes it from the checks of the lane that ran:

- a red blocking check makes health 0;
- otherwise health is 10 minus what the metrics cost, and each metric costs `10 × weight × (1 - score) / sum of weights`;
- the score goes from 1 at `good` to 0 at `bad`, in a straight line;
- a metric whose tool printed no number, or failed without a counted line, shows "no data" and scores 0. A failed tool that still printed a number is believed, because many tools fail on a finding;
- a metric whose check was skipped is left out.

The row rating is the normalized score multiplied by 10. Show the observed value separately from the rating and the weighted deduction. A failed gate overrides the total, so retain individual ratings and missing-data warnings without claiming additional deductions. Gates without a metric show pass or fail.

## A gate or a metric

A **gate** is a rule with a right answer: types, a layer boundary, a failing test. It blocks.
A **metric** is a quantity that is fine in small amounts: clones, coverage, new edges between modules, suppressions. It costs health.

An advisory metric can reveal a regression and still pass. Even a minimum applies to the combined score. If a specific regression must always block a change, propose a dedicated required check and verify that the merge policy enforces it. Ask separately before adding a gate.

Start with two to four metrics. Each one answers "what will the author do about it?"; drop the ones without an answer.

## Defining a metric

Example for a project that limits checked-in snapshots to keep reviews small. This command lists tracked snapshot paths in Git on any runner.

```json
{ "name": "snapshot-count", "run": "git ls-files -- \"*.snap\"", "report": true,
  "metric": { "count": "\\.snap$", "good": 0, "bad": 10, "weight": 1 } }
```

With two lines, `ui/a.snap` and `ui/b.snap`, this metric alone costs two points. With all gates passing the card shows 8/10.

- `number`: a pattern with one group, the value itself.
- `count`: a pattern; the value is the number of output lines that match it.
- `good` and `bad` work both ways: coverage has `"good": 80, "bad": 50`.

Calibrate on the last 20 merged changes or the available sample. Report how many changes the metric applied to and how many had findings. Use the better half as a starting point for `good`. Anchor `bad` to a result the team considers unacceptable. The worst observed value alone cannot establish that threshold. Show the effect on representative changes and label sparse estimates provisional. Keep the metric unscored if the evidence cannot distinguish the two thresholds.

When findings cluster in one scope, such as tests, inspect examples before excluding it. Compare actionable findings and false alarms across scopes. Show what a narrower filter would miss and how it changes scores on the same requests. Ask before changing scoring scope. Excluding a finding from scoring does not disable the underlying check. Prefer diff metrics for the fast lane and whole-repo metrics for the full lane.

## Publish and verify

Show the verdict first and color its indicator by pass or failure. Label the score out of 10 as advisory or give its required minimum. Show each check or metric, result, points lost and a link to the current pipeline. Explain zero from a failed gate. Mark unavailable results and skipped scope. If no valid report exists show Health unavailable. Optional additions include timing, coverage deltas, risk, drift, expanded details, native checks and resolvable discussions. The integrator chooses these independently.

Use the forge API through its authenticated client (such as `gh api` or `glab api`) or [forge.mjs](../scripts/forge.mjs). On GitHub list issue comments for the PR, then create or update by comment ID. On GitLab list notes on the MR by project and IID, then create or update by note ID. For the bundled publisher configure the trusted numeric `HEALTH_PUBLISHER_ID` for app tokens. With user tokens the adapter can read the signed-in user ID. Never derive the ID from the change or its report. Use a stable marker (`<!-- setup-ci-health -->`) and a dedicated publisher identity. Serialize by request and reject stale head results. Preserve unrelated comments. Verify the saved author and body by reading the card back. The bundled publisher prints created, updated or skipped on success. A nonzero exit means publication failed. Keep the error visible even when the publication job is advisory.

Show the request's source revision beside the run link using trusted CI metadata. A cancellation before publication can leave the previous card visible. Match both revision and run before reporting a current score. If the latest run was canceled without a report, mark Health unavailable for that run.

Run the publisher even after failure. Keep credentials and publisher code outside untrusted execution. For forks or restricted branches, configure a trusted provider integration that verifies repository, request, SHA and artifact origin. Treat reports as untrusted data. If no safe writer is available, expose the same card in the request's native check summary where supported, retain the artifact and [hand off](sentinel-setup.md#handoff) missing permissions. An artifact alone leaves publication pending.

On a scratch request, verify a known bad result, its cost or gate, correction in the same card, and the missing-report path. Check expansion in the destination. If disclosures are unsupported, keep the same summaries in plain Markdown with details below or linked. Check an older run cannot overwrite the current result. Keep the previous protections throughout.
