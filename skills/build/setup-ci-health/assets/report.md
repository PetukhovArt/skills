# CI in two lanes: what changed for <project>

<One sentence: the wait before, the wait now, over how many verdicts.>

<The table of `stats.mjs --against`, only the rows that matter to this reader.>

## Targets

| Metric | Before | Target | Reached |
|---|---|---|---|

<For each target that was missed: what blocks the rest, with its measurement.>

## What it is worth

- Waiting: <merges per working day> changes a day x <verdicts per change> x <minutes saved per verdict> x 5 days / 60 = <hours a week the team waits less>.
- Runners: <runner time per verdict before and after> x <verdicts a month> = <hours a month>, <price if the user gave one>.

## What is checked now

| Check | Before | Fast lane | Full lane |
|---|---|---|---|

Left the fast lane: <each check, and the full-lane run that covers it now>.
New rules a program decides: <rule and its tool; how often review raised it before>.

## Red trunk

<Full-lane runs since the switch, how many were red, median time from red to green, fixes by the sentinel and by people.>

## How it was measured

Before: <window, number of verdicts>. After: <window, number of verdicts>. The set of checks differs between the two, so this compares the wait, not the speed of the same work. <Anything unusual in either window.>

## Next

<Up to three items with the number that makes each one worth doing.>
