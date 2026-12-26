# CI in two lanes: what changed for <project>

<State the measured wait and sample size. Compare only equivalent sources. Label local measurements and identify missing baseline data.>

<Use the relevant rows from `stats.mjs --against` or the matching manual measurements. Mark unavailable values and omit calculations that rely on them.>

## Targets

| Metric | Before | Target | Reached |
|---|---|---|---|

<For each target that was missed: what blocks the rest, with its measurement.>

## What it is worth

- Waiting time saved per week = changes per working day × verdicts per change × minutes saved per verdict × working days per week / 60 (hours).
- Runner hours saved per month = reduction in runner minutes per verdict × verdicts per month / 60. Include cost only with a supplied rate.

## What is checked now

| Check | Before | Fast lane | Full lane |
|---|---|---|---|

Left the fast lane: <each check, and the full-lane run that covers it now>.
New rules a program decides: <rule and its tool; how often review raised it before>.

## Red trunk

<Full-lane runs since the switch, how many were red, median time from red to green, fixes by the sentinel and by people.>

## How it was measured

<For each available window give the source, dates, filters and verdict count. Explain changes in coverage or infrastructure that affect the comparison.>

## Next

<Up to three items with the number that makes each one worth doing.>
