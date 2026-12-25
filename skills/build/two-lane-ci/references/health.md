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

Take `good` and `bad` from the project's own numbers. Run the metric on the last 20 merged changes: `good` is what the better half reaches, `bad` is the worst one the team would still send back. In the fast lane prefer tools that look at the diff; a number about the whole repo cannot be moved by one change, so its place is the full lane.

## From a report to a gate

1. Two weeks as a report. Read every score marked yellow or red (under 9) and ask whether the change deserved it. Fix the metric where it did not.
2. Set `"health": { "min": <the score that separated the changes you would send back> }`.
3. When a metric is always at `good`, turn it into a gate.

Raise the minimum when the median rises, not on a date.

## Risk of a change

Health describes the code. For "can this merge without a person", combine it with what the change touches: keep a list of paths where a person always reviews (payments, authorization, migrations, public API, the pipeline itself), enforced by code owners. A change outside that list, green and with health at the minimum or above, is a candidate for auto-merge. Start with documentation and dependency patches and widen the list as the escape count stays low ([checks.md](checks.md#what-a-dependency-graph-cannot-see)).
