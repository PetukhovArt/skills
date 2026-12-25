---
name: setup-ci-health
description: "Measures a project's CI, finds how fast it could be, and rebuilds it as two lanes: a fast diff-scoped verdict on every change, and a scheduled full run that an agent keeps green."
disable-model-invocation: true
---

# Setup CI health

- **Fast lane**: the verdict a change waits for. It runs only the checks its diff can break, inside a **budget** that comes from the target of step 4.
- **Full lane**: every check on the whole trunk plus the builds, on a schedule. It catches what the fast lane let through, such as two changes that are green apart and red together.
- **Sentinel**: watches the full lane. While it is red, one issue is open; the sentinel reproduces the failure, has an agent fix it, verifies the fix and publishes it.
- **Health**: a 0 to 10 score of each lane, computed from the checks.

A program gives every verdict. An agent works only where a program said red, and a program checks its work.

Works for a project in any language: a check is a command and the globs that trigger it, and every tool is chosen on the spot from what the project has and its ecosystem offers. The scripts are Node 20+ files; a project that has no Node in its CI gets the lane runner [in its own language](references/porting.md) instead. The scripts have no packages to install.

## 1. Check access

From the project root, with `<skill>` as this folder:

```
node <skill>/scripts/preflight.mjs
```

It takes seconds, reads only, and prints one row for each thing the skill needs: the git history, the CI config, the forge and the sign-in to it, the trunk, runs, logs, merged changes, and the rights to push and to change CI settings. On a self-hosted forge set `FORGE=github` or `FORGE=gitlab`. Without Node on this machine, check the same rows by hand with `git` and `gh` or `glab`.

- **Missing**: tell the user what is lost and the command from the last column, all rows in one message, and wait. The user signs in: a token never goes through the chat. Run the script again after it.
- **The user cannot or will not fix it**: go on with less and say what is lost. Without a forge the skill still times the checks here, maps them and builds the lanes; on a forge without an adapter read [references/platforms.md](references/platforms.md#other-forges).
- **Limited**: go on, and carry the row into the plan: a setting that needs a maintainer becomes a step with that person's name on it.

Done when every row is ok, or the user knows what its absence costs.

## 2. Measure

```
node <skill>/scripts/stats.mjs --trunk <branch> --out <file outside the repo>
```

Step 1 printed the trunk. In a project without pull or merge requests the script measures pushes to the trunk: add `--workflow <file or pipeline name>` to leave out release runs. Keep the saved file: it is the "before" of step 8 and cannot be collected later. A project without CI has no "before": time its checks locally. Without Node here, take the same numbers from the forge's API.

The report ends with the **critical path** of a typical verdict: the jobs it waited for one after another, the waits between them and their steps. Sort those lines into losses and work by [references/targets.md](references/targets.md#1-split-the-critical-path). When more than a fifth of the verdicts are red, open three failed logs: a broken pipeline step or a lost runner becomes the first line of the plan, because it hides what the checks say.

Done when the numbers are saved, every line of the critical path is a loss or work, and frequent red has a named cause.

## 3. Map

Read the CI config with its includes, the hooks, the task runner, the lock files, the branch rules, the merge method and the release flow. Look for what publishes: a release that starts from a push to the trunk needs its own row, with an answer to whether it can publish while the checks on that commit are red. Then make one row per check: what it catches, where it runs now, how it can follow the diff ([references/checks.md](references/checks.md#how-a-check-follows-the-diff)), its time on the whole repo and its time on a typical diff (the last merged change of median size). Take whole-repo times from CI logs where they exist; run the rest one at a time.

Then go over **every tool**, not only the checks: package manager, test runner, compiler and type checker, bundler, linters, formatters, import checker, container build, caches, and those that run only in a hook or an editor. Write down each one with its time. For one that sits on the critical path, takes over 10 s on the whole repo, or was cut down to a few files or moved out of CI because it is slow, look for a [faster replacement](references/checks.md#replacing-a-slow-tool) and measure both on this repo.

Hold the rows against [what a full set covers](references/checks.md#what-a-full-set-covers) and mark each kind present, missing or not needed here. For a missing kind worth having, [choose a tool](references/checks.md#choosing-a-tool) and try it; for architecture start from the [candidates by language](references/architecture.md). Add the rules nobody enforces yet: written rules without a check, and themes that came up three or more times in the review threads of the last 30 merged changes. Keep those a program can decide from files and diff. If the `determinism-discovery` skill is installed, tell the user to run it: its report replaces this paragraph.

Done when every check has all five fields, or the reason a time could not be taken, every kind has a mark, and every slow tool, the package manager and the test runner included, has a measured replacement or the reason it stays.

## 4. Judge

First set the targets by [references/targets.md](references/targets.md): the floor of the critical path, then today, a safe and a bold number for the wait, the red verdicts the change did not cause, the time the trunk stays red, and the runner time. Aim at the bold one. "It cannot be faster" needs the measurement or the hard constraint that proves it: the time a loss takes today is not one. Where today's number is already good, the target is to hold it.

Then decide from the numbers which parts this project needs, before asking anything. The limits below are starting points: move one when the project gives a reason, and say so. "You do not need this" is a good result: say it first and plainly.

| Part | Worth it when | Otherwise |
|---|---|---|
| Fast lane | p95 of the verdict is over two minutes, and the floor is well below it | keep the pipeline; skip code checks on changes that touch only documents |
| Full lane on a schedule | something leaves the fast lane, or changes that were green apart break the trunk | the pipeline on each push to the trunk is the full lane |
| Hourly schedule | several merges a day | on each push to the trunk, heavy jobs nightly |
| Sentinel | the trunk is red more than about once a month | the forge's failure notification |
| Health | people argue about quality in review, or many changes come from agents | nothing |
| Merge queue | the arithmetic in [references/merge-flow.md](references/merge-flow.md) | nothing |
| Loss taken out of the critical path | the floor is well below today's wait | hold today's number |
| Replacing a slow tool | step 3 measured a faster one that covers what the team needs | the old tool stays, and the report says what holds it |
| New checks | step 3 found a missing kind or a rule without a check | nothing |
| Release gate | a release can publish while the checks on its commit are red | nothing |

Done when every metric has its three numbers or "hold", every loss left in the bold target has its proof, and every part has a yes or a no with the number behind it.

## 5. Ask

Open with the finding in one or two sentences: how long a change waits now, how long it could wait, what stands between the two, and what you would do. A floor with an estimate in it is called an estimate. Explain "fast lane", "full lane" and "sentinel" in a few words at first use; the reader may know none of them. Before the questions show one table at most, the parts from step 4 with their yes or no; save the measurements and the map to a file outside the repo and give its path.

Then one round of **at most five questions**, through the harness's question tool when it has one, otherwise as a numbered list the user can answer with "as recommended". Ask only what the numbers and the repo leave open and what would change the plan. Each question names a consequence the user would notice, gives your recommendation from step 4 and the price of the alternative. The first one is always how far to go: the bold target with everything it takes, the safe one with a smaller part, or stop here.

An opening and a first question of the right size:

> A change waits 12 minutes for CI, and by my estimate it could be 90 seconds: 9 minutes are the benchmark, and 1.5 more go to installing the same packages again. I would run the benchmark after the merge and keep the packages between runs.
>
> 1. How far do we go? **To 90 seconds (recommended)**: the benchmark after the merge, packages kept on the runner, a watcher for the main branch. Or to 3 minutes: only the benchmark moves, and nobody is told when the main branch breaks. Or nothing.

Usual candidates, when their part is in:

- What may leave the wait for a change: builds, other operating systems, benchmarks, end-to-end tests. The price is that a break is found after the merge.
- A release that starts from the trunk: hold publishing until the full lane is green on that commit (recommended), or publish at once.
- The sentinel: only report, or also open fixes; where it runs and which agent command it uses ([references/sentinel.md](references/sentinel.md)). Start with `notify`; `push` comes after ten fixes merged unedited.
- The language of the lane runner, only when the project's CI has no Node: a port to the language its CI scripts already use (recommended, the team can read and change it), or the ready Node scripts with one more program on the runner.
- A slow tool: replace it and remove it from the repo, keep it in the full lane for the few rules the new one lacks, or leave it. Give both times and name the rules that would go.
- Which of the new checks to add now.

List everything else under "I will do this unless you object", one line each: the targets of the other metrics, the budget, the schedule, health as a report without a minimum ([references/health.md](references/health.md)), code owners for check configs.

Done when the user has answered. Then one of three paths:

- **Stop**: give the path of the saved numbers and end.
- **No lane**: only a loss taken out (install, cache, a job off the critical path), a replaced tool, new checks, a release gate or a skip for documents. Copy nothing from `scripts/`. Plan a table of edits to the existing pipeline (file, edit, what it catches, how it will be seen red), and after a go make one change per edit: a check is a step of the pipeline that exists, a [release gate](references/platforms.md#a-release-waits-for-the-checks) is a dependency of the publishing job, and the skip for documents sits inside the job, so a required check still reports. See each new check red once on a planted violation, then green. For an edit that saves time run `stats.mjs --against` as in step 8, take it back when it won nothing, and give the number reached beside the target. Done when every edit has its proof, and skip steps 6 to 8.
- **Lanes**: steps 6 to 8.

## 6. Plan

Write the draft `lanes.json` outside the repo and run it with `lanes.mjs --config <draft> --base <commit>` on a typical diff, checked out with its parent as the base: checks that run together slow each other, so a sum of single times is too low.

Show a table with one row per check: lane, command on a diff, command on the whole repo, what triggers it, measured time. Below it: the targets (today, safe, bold) and the seconds each slice should win on the way there, which add up to the difference; the expected verdict (start-up and install from step 2 plus the draft's run), what moves out of the fast lane and which full-lane run still covers it, the health metrics if health is in, the order of changes from step 7, and what [references/merge-flow.md](references/merge-flow.md) suggests about the queue and the files where changes collide, as advice outside the build. Say that the health report ends with a link to this skill and that `"credit": false` removes it.

Save the plan next to the measurements. Steps 7 and 8 take days or weeks: a later session reads that file and goes on from the first slice that is not merged, so tick each slice there.

Done when the user says go.

## 7. Build

Only the parts the user chose. One change per slice, each by the project's own commit and review rules. Read [references/platforms.md](references/platforms.md) before writing pipeline files, for the runner's own shell and OS.

1. **Fast lane.** Copy `lanes.mjs` and `forge.mjs` from `scripts/` into the project (with the sentinel also `sentinel.mjs` and `fixer-brief.md`): `ci/`, or `lanes/` when the project already has a `ci/`; then change the path in the templates and in `runAll`. When the user chose another language, write the runner by [references/porting.md](references/porting.md) and go on only after `conformance.mjs` passes. Write `ci/lanes.json` from [assets/lanes.example.json](assets/lanes.example.json), ignore `reports/` in git, add the pipeline from [assets/github/](assets/github) or [assets/gitlab/](assets/gitlab). `node ci/lanes.mjs --list` prints what a diff would run. Keep the old jobs required and run both until they agree on ten changes, enough to meet each kind of diff once (with few changes: on the planted breaks of step 8); then make the lane required and delete the old jobs. A project whose build tool already finds what a change affects keeps it as the engine: one check calls that command.
2. **Full lane** on its schedule, skipping a commit that is already green. When a push to the trunk publishes a release, the release [waits for this lane](references/platforms.md#a-release-waits-for-the-checks) from the same change on: otherwise what left the fast lane ships untested.
3. **Protection.** Code owners for the pipeline files, `ci/` and every linter and test config, so a red check is fixed in the code.
4. **Sentinel** in `notify`, then in the mode the user chose.
5. **Replaced tools**, one tool per change, by [the same section](references/checks.md#replacing-a-slow-tool): the old one leaves the repo in the change that brings the new one.
6. **New checks** from step 3, one rule per change. A rule with old violations starts on the diff or on a baseline that only shrinks.
7. **Speed**, while the verdict is over the chosen target: [references/speed.md](references/speed.md), top to bottom, the largest loss of the critical path first. A slice that wins nothing on real runs is taken back.

Done when each slice is merged, or the user stopped at a slice.

## 8. Prove

Green shows nothing until red was seen. On a scratch branch:

- plant one violation per blocking check: the fast lane goes red and names that check;
- change only a document: checks that do not read documents are skipped;
- delete a source file, then change a lock file: tests and then every check run on the whole repo;
- break the trunk of a throwaway fork or a test branch listed in `sentinel.branches`: the issue opens, and closes after the next green run.

After 20 verdicts on the new pipeline (with fewer, one slow run moves the p95), compare and fill [assets/report.md](assets/report.md) for whoever pays for the project:

```
node <skill>/scripts/stats.mjs --trunk <branch> --since <switch date> --against <the saved file>
```

The set of checks changed between the two windows: the report says so, and lists what left the fast lane and where it runs now. A missed target goes in with the number reached and the proof of what blocks the rest.

Then make the result stay: set `budget` in `lanes.json` to what was reached, by [references/targets.md](references/targets.md#5-hold-what-was-reached).

Done when every blocking check was seen red, the report has measured numbers only, and the budget holds the reached time.

## Rules that hold in every step

- **Fail closed.** No diff base, an empty diff in CI, a deleted file, an unknown config key, a check that crashed: the lane runs more or goes red.
- **A speed-up keeps its checks.** Whatever leaves the fast lane runs in the full lane.
- **One command everywhere.** Hooks, agents, people and CI call `ci/lanes.mjs`, so a red pipeline can be repeated locally with the same line.
- **Checks are fixed in code.** Suppressions, baselines and check configs change only with an owner's approval.
