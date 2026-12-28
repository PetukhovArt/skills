# Speed: where the minutes go

The goal is the target of [targets.md](targets.md), and only the critical path counts: a job beside it can get twice as fast and nobody waits less. Work from the top: each line is usually cheaper and worth more than the ones below. Change one thing, then measure it on real runs before the next.

1. **Stop repeated work.** The same check in two jobs, two pipelines for one push, preview sites or installers nobody opens. A new push cancels the run of the previous one.
2. **Move work to the full lane.** Builds, integration and end-to-end suites, coverage, mutation tests, scans of the whole repo.
3. **Follow the diff.** [checks.md](checks.md).
4. **Pay for start-up once.** Each job costs a queue slot, a container, a checkout and an install.
   - Few runners: one job that runs all checks in parallel. Splitting only adds start-up and waits for the same machine.
   - Many idle runners: split off the check that finishes last, when its time is more than twice the start-up of a job.
5. **Reuse dependencies.** Compare the [cache paths](#dependency-caches) supported by the runner. Unpacking a large cache can take longer than an install from a local mirror.
6. **Keep incremental state.** Type checker build info, compiler cache, test cache. Written by the full lane on the trunk, read by the fast lane: a change starts from a warm trunk.
7. **Faster tools of the same kind**, the package manager and the test runner included. [Replacing a slow tool](checks.md#replacing-a-slow-tool).
8. **Tests themselves.** Workers equal to the cores left by the checks that run beside them. Isolation only for files that need it. The ten slowest files, one by one.
9. **Shards and stronger runners**, when the rest is done. Compare the price of a machine with the hours the team waits.

## Dependency caches

Trace dependency resolution through the actual install scripts before switching to a frozen install or reusing an installed tree. Check for lock file rewrites, generated inputs and packages deliberately refreshed on each run. A stable lock file alone cannot identify those inputs. Preserve the refresh step or agree on a new update policy. Verify that a refresh still works with a warm cache.

For floating versions, record what actually resolved on each run. Compare base and head with matching versions of unchanged dependencies. Preserve dependency changes made by the request itself. When other inputs drift, flag the comparison and isolate the difference before attributing a regression to the request or the package.

When installation or transfer holds the verdict, name the mechanism in the recommendation. A package download cache can save network time while installation still runs. Reusing an installed tree can skip installation only if the job preserves it and all inputs match. An artifact passed between jobs still costs upload, download and extraction.

Trace what each job restores, clears, installs, saves and passes on. Check actual paths, keys, runner persistence and logs. Compare a cold run with a warm run on the same inputs and verify invalidation after an input changes. For installed dependencies include the platform, runtime, package manager, lock file and relevant install settings. Keep untrusted writes out of trusted caches. Report which steps remain on the critical path and their measured costs.

## Diagnose before redesign

For a dominant job, compare wall time with the timeline of active work. Inspect gaps before the first case, between files and after the last result. Check CPU use, memory pressure and competing jobs where available. Low utilization can mean downloads, retries, locks, timeouts or a single slow file. Trace an actual wait to its command or dependency. Do not infer the cause from core count or summed worker times.

Test the smallest fix on the unchanged full workload first. Keep revision, runner class, job image, dependency state, concurrency and cache conditions comparable. Vary one factor at a time. Verify the same files and assertions still run. Report sample size and any overlap with other jobs.

To measure test selection, pair the full and affected suites on the same change with the same competing checks. Compare only matched changes when a follow-up trial covers fewer revisions. Measure a file split at the original worker count before changing concurrency. Similar durations alone cannot identify the slow file. Check its actual finish time against the last worker.

Before reporting a target hit, verify the run used the proposed worker count, corrected selection and all required checks. If a check aborted early or tests were missing, retain the timing only for diagnosis. Remeasure the intended configuration together. Adding timings from separate trials cannot establish the effect of contention.

A stripped pipeline or local probe can isolate a cause. Label it in the answer and list omitted jobs. Before claiming a faster verdict, verify on a representative request pipeline with normal competing work and publishing disabled. Report job time and total wait separately. Revisit proposals that change code or reduce pre-merge coverage only if the new bottleneck warrants them.

## Traps

- **Two checks that each take all cores** are slower together than one after another. Give each a worker limit.
- **A cache key without the OS or the tool version** restores files built for another machine.
- **A cache that every change writes** evicts the trunk's. Changes read, the trunk writes.
- **A shallow clone** hides the diff base. `lanes.mjs` fetches the missing commit; other tools may treat everything as changed or, worse, nothing.
- **A retry on failure** hides a flaky test. Retry runner failures only; a flaky test gets an issue and an owner.
- **Growth.** A lane gets slower by a few seconds a week. [Hold what was reached](targets.md#5-hold-what-was-reached).
