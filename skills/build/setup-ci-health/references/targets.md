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

Do it for each kind of change that is common here, since one number hides the difference: group the merged changes of the window by what they would trigger (documents only, a few tests, most of the tests, everything) and write the share of each group. When more than one change in twenty triggers most of the checks, that group holds the p95: look for the reason, a file everything imports, a knot of import cycles, a config that changes with each feature. That reason is a loss too, with its own slice in the plan.

Every number in the sum is measured on this repo or carries the word "estimate" and the run that would settle it.

An example with invented numbers: a change waits 14 min, of which 1 min queue, 3 min install, 1 min artifacts and 9 min all tests. With the install kept between runs (10 s), start-up (10 s) and only the affected tests (80 s, measured) the floor is 100 s. Safe target 5 min, bold target 2 min.

## 3. Three numbers per metric

| Metric | Today | Safe | Bold |
|---|---|---|---|
| Wait for a verdict, median and p95 | `stats.mjs` | what moving and scoping checks gives, already measured | the floor, rounded up to a number people remember |
| Red verdicts the change did not cause | the share among the failed logs you read | the most frequent cause gone | 0 |
| Trunk red until green | `stats.mjs` | reported at once, with one owner | one full lane to see it, one to confirm the fix |
| Runner time per verdict | `stats.mjs` | without repeated work | the sum of the remaining work |

The bold column is the plan, the safe column its fallback: for each slice write the seconds it should win, and what happens when it does not. A bold slice that made things worse is rolled back.

**Hold instead of chase** when the wait is already under two minutes at p95 (people still wait for it instead of starting something else), or when the time saved in a month (merges x verdicts per change x minutes) is less than the work costs. Then today's number is the target, and "keep it" is the whole plan for that metric. Judge each metric alone: a fast pipeline can still have a trunk that stays red for days.

## 4. "Cannot" comes with its proof

Each loss that stays in the bold target gets one line in the plan: how many seconds, and the measurement or the hard constraint that keeps it.

- **Proof**: the install takes 95 s with the folder kept and the lock file unchanged; the runner is wiped after each job by company rule; the longest test alone takes 4 minutes and covers this file.
- **No proof**: "start-up and install take 100 s today", since that is the loss itself; one failed try; a setting that needs a maintainer, which is a request with that person's name on it.

Test a doubtful loss the cheap way first: run the install twice on the same lock file, time the affected tests of a typical diff, read the cache lines in three job logs.

## 5. Hold what was reached

- `budget` in `lanes.json` covers the run of the lane itself, so it is the target minus queue, start-up, checkout and install. Start with the safe number.
- When a slice lands and 20 verdicts agree, lower the budget to the new p95 of the lane. It only falls: raising it needs the same approval as a baseline.
- Every report over the budget names the slowest check. More than one change in twenty over it means the p95 is lost: take the next line of [speed.md](speed.md) for that check.
- Without `lanes.json` there is no budget: `stats.mjs` alone holds the number.
- Run `stats.mjs --trunk <branch> --since <switch date> --against <the saved file>` once a month and after each change of runners. It also measures queue, install and the time the trunk stays red.
