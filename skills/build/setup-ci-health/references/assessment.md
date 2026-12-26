# Assess the current pipeline

## 2. Measure

When Node and the forge adapter can read CI runs and merged changes, save the baseline outside the repo:

```
node <skill>/scripts/stats.mjs --trunk <branch> --out <file outside the repo>
```

Use the trunk from step 1. With no request runs, the script measures pushes to the trunk. Use `--workflow <file or pipeline name>` to isolate the verdict from releases. Restrict timing to required jobs with repeated `--job <exact name>` when the provider cannot identify optional jobs. For GitHub the adapter assumes jobs are required unless specified. For GitLab it uses the job’s allowed-failure flag. Include every required matrix variant. A missing required job leaves that verdict untimed. Runner cost still includes optional work. Keep the JSON intact for the [timing comparison](rollout.md#timing-comparison). Record the source, filters and window alongside it.

If the script cannot collect a baseline, save the [manual measurements](platforms.md#other-forges) instead. With no accessible runs, time the checks locally and label the results local. Mark unavailable CI metrics and the evidence needed to measure them.

For a timed verdict, [split the critical path](targets.md#1-split-the-critical-path) into losses and work. As a default, inspect three failed logs when more than a fifth of verdicts are red, or all available if fewer. This limits initial triage while checking for recurring delays. Adjust the sample for rare, expensive failures. Separate unrelated reds from changes that broke their own checks. Put a broken pipeline step or lost runner first in the plan.

For red-to-green timing use the same event and stable workflow identity. Keep open failures visible. With per-commit pipeline names, indistinguishable unnamed pipelines or different job sets under the same name, verify the series manually or mark recovery timing unavailable.

Done when the baseline and its gaps are saved, every known part of the path is classified and frequent failures have a cause or a named evidence gap.

## 3. Map

Identify the product, architecture, toolchain, critical behavior, conventions and past regressions from code, docs and history. Use those findings to [design Health](health.md) and reduce repeat review work.

Read the CI config and includes, hooks, task runner, lock files, branch rules, merge method and release flow. For each release triggered by a trunk push, record whether publishing can proceed while checks on that commit are red.

Make one row per check with what it catches, where it runs, [how it follows the diff](checks.md#how-a-check-follows-the-diff), whole-repo time and typical diff time. Use the most recent merged change of median size or a named representative diff if history is missing. Take whole-repo times from CI logs where available. Run remaining measurements one at a time in a disposable checkout with publishing disabled.

Use ten seconds as an initial cutoff to limit replacement trials to material savings. Lower it when the whole budget is short. Go over **every tool**, not only the checks: package manager, test runner, compiler and type checker, bundler, linters, formatters, import checker, container build, caches, and those that run only in a hook or an editor. Write down each one with its time. For one that sits on the critical path, takes over 10 s on the whole repo, or was cut down to a few files or moved out of CI because it is slow, look for a [faster replacement](checks.md#replacing-a-slow-tool) and measure both on this repo.

Audit [test cost and behavior](test-deslop.md) across the repository. Separate expensive setup from redundant coverage. Record findings even when no cleanup is warranted.

If the user has a `determinism-discovery` report, reuse its findings and fill the gaps below.

Hold the rows against [what a full set covers](checks.md#what-a-full-set-covers) and mark each kind present, missing or not needed here. For a missing kind worth having, [choose a tool](checks.md#choosing-a-tool) and try it; for architecture start from the [candidates by language](architecture.md). Map written rules and [recurring review themes](checks.md#review-work) to existing checks, proposed rules or review guidance.

Done when every check has all five fields or a reason for missing data, every kind has a mark, and each slow tool has a measured replacement or the reason it stays. Record any unavailable review history.

## 4. Judge

[Compute the floor and targets](targets.md) for verdict wait, unrelated failures, time the trunk stays red and runner time. Recommend the bold target where measurements support it. For each remaining loss cite the measurement or hard constraint that keeps it.

Recommend parts before the interview. Adjust these starting points with evidence from the project. Lead with what the team can skip.

| Part | Worth it when | Otherwise |
|---|---|---|
| Fast lane | p95 of the verdict is over two minutes, and the floor is well below it | keep the pipeline and skip only checks unaffected by document changes |
| Full lane on a schedule | something leaves the fast lane, or changes that were green apart break the trunk | the pipeline on each push to the trunk is the full lane |
| Hourly schedule | several merges a day | on each push to the trunk, heavy jobs nightly |
| Sentinel | broken or missing branch checks cost time, or the user requested it | keep existing alerts |
| Health on every request | choose applicable base and project metrics | keep the card and identify unavailable evidence |
| Merge queue | the [queue capacity and failure history](merge-flow.md#the-queue-decision) justify it | leave the queue unchanged |
| Loss taken out of the critical path | the floor is well below today's wait | hold today's number |
| Replacing a slow tool | step 3 measured a faster one that covers what the team needs | the old tool stays, and the report says what holds it |
| Test cleanup | the audit identified a supported change and its proof | keep the existing cases and report gaps |
| New checks | step 3 found a missing kind or a rule without a check | nothing |
| Release gate | a release can publish while the checks on its commit are red | nothing |

Done when each metric has today, safe and bold values, a hold decision or a documented gap. For each part record yes, no or the missing evidence that blocks a decision.
