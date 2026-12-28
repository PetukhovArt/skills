# Targets: how fast this pipeline could be

The time a change waits today says what the pipeline costs, not what it could cost. The limit is the **critical path** (the chain of jobs a verdict waits for) with the losses taken out. Compute it before naming a target: a target sized to what feels possible keeps the losses in.

## 1. Split the critical path

`stats.mjs` estimates the path of a typical verdict from job times. Check the dependencies in the CI config before treating consecutive jobs as a chain. Count each wait once and use steps to split a job's time, without adding them to its total. Read the log when a step hides two things.

| Loss | What is left of it | How |
|---|---|---|
| Queue, wait for another job | close to 0 | fewer jobs on the path, cancel replaced runs, a free runner |
| Start-up and checkout | seconds | a warm runner or a ready image, a shallow clone that has the diff base |
| Install, cache restore, artifacts passed between jobs | seconds while the lock file is the same | [install once per lock file](speed.md); check that the cache key can hit at all: a key with a job or commit id never does |
| Work this diff cannot break | 0 | [follow the diff](checks.md#how-a-check-follows-the-diff) |
| The same work twice | 0 | one job, one build |
| A slow tool | the measured time of its successor | [replace it](checks.md#replacing-a-slow-tool) |
| A rerun of a flaky check or a lost runner | 0 | an owner for the flaky check, retry only for runner failures |

What stays is **work**: the checks this diff can break, each with the fastest tool that does the job.

## 2. Compute the floor

`floor = remaining setup + longest required chain of checks on the diff`. Include checkout, install and any unavoidable waits in setup. For independent checks running in parallel, take the longest one. When they share too few cores, measure them together.

Do it for each kind of change that is common here, since one number hides the difference: group the merged changes of the window by what they would trigger (documents only, a few tests, most of the tests, everything) and write the share of each group. If more than one change in twenty triggers broad checks, account for those changes in the p95 estimate. Verify their actual timings before blaming imports or proposing an application refactor. Do not predict a time below the mandatory full run for that tail without a measured way to shorten it.

Every number in the sum is measured on this repo or carries the word "estimate" and the run that would settle it.

An example with invented numbers: a change waits 14 min, of which 1 min queue, 3 min install, 1 min artifacts and 9 min all tests. With the install kept between runs (10 s), start-up (10 s) and only the affected tests (80 s, measured) the floor is 100 s. Safe target 5 min, bold target 2 min.

## 3. Three numbers per metric

| Metric | Today | Safe | Bold |
|---|---|---|---|
| Wait for a verdict, median and p95 | `stats.mjs` | what moving and scoping checks gives, already measured | the floor, rounded up to a number people remember |
| Red verdicts the change did not cause | the share among the failed logs you read | the most frequent cause gone | 0 |
| Trunk red until green | `stats.mjs` | reported at once, with one owner | one full lane to see it, one to confirm the fix |
| Runner time per verdict | `stats.mjs` | without repeated work | the sum of the remaining work |

Record the selected target with its start and end events, limit, statistic and covered changes. Clarify material ambiguity before ranking options. Measure a whole pipeline through completion if requested, including work after the merge verdict. Never silently narrow "every request" to typical changes or substitute a median for p95. Show broad changes in the original population even when proposing a separate limit.

For a per-request limit report confirmed hits, confirmed misses and unknowns. A measured required step inside the target window can prove a miss on its own. A short step cannot prove a hit without the complete elapsed time. For example, 90 seconds of tests plus about 20 seconds of setup leaves a target under 120 seconds unverified if queue and completion times are missing. Report job failures separately from timing, even when every test passed.

Plan against the target the user selects. For each slice state how many seconds it should save and what happens if it falls short. Follow the [timing comparison](rollout.md#timing-comparison).

**Without an explicit speed target**, suggest holding when the wait is already under two minutes at p95 (people still wait for it instead of starting something else), or when the time saved in a month (merges x verdicts per change x minutes) is less than the work costs. Then today's number is the target, and "keep it" is the whole plan for that metric. Judge each metric alone: a fast pipeline can still have a trunk that stays red for days.

## 4. "Cannot" comes with its proof

Each loss that stays in the bold target gets one line in the plan: how many seconds, and the measurement or the hard constraint that keeps it.

- **Proof**: the install takes 95 s with the folder kept and the lock file unchanged; the runner is wiped after each job by company rule; the longest test alone takes 4 minutes and covers this file.
- **No proof**: "start-up and install take 100 s today", since that is the loss itself; one failed try; a setting that needs a maintainer, which is a request with that person's name on it.

Test a doubtful loss the cheap way first: run the install twice on the same lock file, time the affected tests of a typical diff, read the cache lines in three job logs.

## 5. Hold what was reached

- `budget` covers the fast lane itself. For a selected verdict target, subtract time outside the lane on its critical path, including queue, startup, checkout, install and downstream jobs. Count only non-overlapping time. Check parallel paths against the target separately. If the result is unknown or nonpositive, resolve the timing gap before setting a budget.
- Check the budget on the representative runs available during setup. Record the sample size and uncertainty. Investigate an overrun with the [speed guide](speed.md). Leave subsequent tracking to the team.
