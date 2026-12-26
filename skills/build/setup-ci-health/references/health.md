# Health: one number a team can act on

`lanes.mjs` computes it from the checks of the lane that ran:

- a red blocking check makes health 0;
- otherwise health is 10 minus what the metrics cost, and each metric costs `10 × weight × (1 - score) / sum of weights`;
- the score goes from 1 at `good` to 0 at `bad`, in a straight line;
- a metric whose tool printed no number, or failed without a counted line, shows "no data" and scores 0. A failed tool that still printed a number is believed, because many tools fail on a finding;
- a metric whose check was skipped is left out.

## A gate or a metric

A **gate** is a rule with a right answer: types, a layer boundary, a failing test. It blocks.
A **metric** is a quantity that is fine in small amounts: clones, coverage, new edges between modules, suppressions. It costs health.

Start with two to four metrics. Each one answers "what will the author do about it?"; drop the ones without an answer.

## Defining a metric

```json
{ "name": "clones", "run": "<clone detector>", "report": true,
  "metric": { "number": "(\\d+) clones found", "good": 0, "bad": 10, "weight": 1 } }
```

- `number`: a pattern with one group, the value itself.
- `count`: a pattern; the value is the number of output lines that match it.
- `good` and `bad` work both ways: coverage has `"good": 80, "bad": 50`.

Calibrate `good` and `bad` on the last 20 merged changes. Set `good` to what the better half reaches and `bad` to the worst result the team would send back. With less history, label the thresholds provisional and keep collecting data. Prefer diff metrics for the fast lane and whole-repo metrics for the full lane.

## From a report to a gate

Keep health report-only for at least two weeks. Review scores under 9 against the team's decisions and correct misleading metrics. If the team wants a gate and the sample supports a cutoff, propose `"health": { "min": <score> }`. Apply or raise the minimum only with owner approval. For a metric consistently at `good`, consider proposing a separate blocking rule.

## Risk of a change

Health describes the code. For "can this merge without a person", combine it with what the change touches: keep a list of paths where a person always reviews (payments, authorization, migrations, public API, the pipeline itself), enforced by code owners. A change outside that list, green and with health at the minimum or above, is a candidate for auto-merge. Start with documentation and dependency patches and widen the list as the escape count stays low ([checks.md](checks.md#what-a-dependency-graph-cannot-see)).
