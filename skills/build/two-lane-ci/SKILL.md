---
name: two-lane-ci
description: "Measures a project's CI and rebuilds it as two lanes: a fast diff-scoped verdict on every change, and a scheduled full run that an agent keeps green."
disable-model-invocation: true
---

# Two-lane CI

- **Fast lane**: the verdict a change waits for. It runs only the checks its diff can break, inside a **budget** (two minutes by default).
- **Full lane**: every check on the whole trunk plus the builds, on a schedule. It catches what the fast lane let through, such as two changes that are green apart and red together.
- **Sentinel**: watches the full lane. While it is red, one issue is open; the sentinel reproduces the failure, has an agent fix it, verifies the fix and publishes it.
- **Health**: a 0 to 10 score of each lane, computed from the checks.

A program gives every verdict. An agent works only where a program said red, and a program checks its work.

Needs `git` and Node 20+ where checks run, and a signed-in `gh` or `glab` (or `GITHUB_TOKEN` / `GITLAB_TOKEN`). The scripts have no packages to install. On another forge, read [references/platforms.md](references/platforms.md#other-forges) first.

## 1. Measure

From the project root, with `<skill>` as this folder:

```
node <skill>/scripts/stats.mjs --trunk <branch> --json > <file outside the repo>
node <skill>/scripts/stats.mjs --trunk <branch>
```

On a self-hosted forge set `FORGE=github` or `FORGE=gitlab`. In a project without pull or merge requests the script measures pushes to the trunk: add `--workflow <file or pipeline name>` to leave out release runs. Keep the JSON: it is the "before" of step 7 and cannot be collected later. A project without CI has no "before": time its checks locally.

The report splits the job that finishes last into steps. Sort them into queue, start-up, checkout, install and work. When more than a fifth of the verdicts are red, open three failed logs: a broken pipeline step or a lost runner is repaired first, because it hides what the checks say.

Done when the JSON is saved, the slowest job is split, and frequent red has a named cause.

## 2. Map

Read the CI config with its includes, the hooks, the task runner, the lock files, the branch rules, the merge method and the release flow. Look for what publishes: a release that starts from a push to the trunk needs its own row, with an answer to whether it can publish while the checks on that commit are red. Then make one row per check: what it catches, where it runs now, how it can follow the diff ([references/checks.md](references/checks.md)), its time on the whole repo and its time on a typical diff (the last merged change of median size). Take whole-repo times from CI logs where they exist; run the rest one at a time.

Add the rules nobody enforces yet: written rules without a check, and themes that came up three or more times in the review threads of the last 30 merged changes. Keep those a program can decide from files and diff. If the `determinism-discovery` skill is installed, tell the user to run it: its report replaces this paragraph.

Done when every check has all five fields, or the reason a time could not be taken.

## 3. Judge

Decide from the numbers which parts this project needs, before asking anything. "You do not need this" is a good result: say it first and plainly.

| Part | Worth it when | Otherwise |
|---|---|---|
| Fast lane | p95 of the verdict is over the budget of 120 s | keep the pipeline; skip code checks on changes that touch only documents |
| Full lane on a schedule | something leaves the fast lane, or changes that were green apart break the trunk | the pipeline on each push to the trunk is the full lane |
| Hourly schedule | several merges a day | on each push to the trunk, heavy jobs nightly |
| Sentinel | the trunk is red more than about once a month | the forge's failure notification |
| Health | people argue about quality in review, or many changes come from agents | nothing |
| Merge queue | the arithmetic in [references/merge-flow.md](references/merge-flow.md) | nothing |
| New checks | step 2 found a rule without a check | nothing |

Done when every part has a yes or a no with the number behind it.

## 4. Ask

Open with the finding in one or two sentences: how long a change waits now, what holds it up, and what you would do. Explain "fast lane", "full lane" and "sentinel" in a few words at first use; the reader may know none of them. Before the questions show one table at most, the parts from step 3 with their yes or no; save the measurements and the map to a file outside the repo and give its path.

Then one round of **at most five questions**, through the harness's question tool when it has one, otherwise as a numbered list the user can answer with "as recommended". Ask only what the numbers and the repo leave open and what would change the plan. Each question names a consequence the user would notice, gives your recommendation from step 3 and the price of the alternative. The first one is always the scope: everything you recommend, a smaller part, or stop here.

Usual candidates, when their part is in:

- What may leave the wait for a change: builds, other operating systems, benchmarks, end-to-end tests. The price is that a break is found after the merge.
- A release that starts from the trunk: hold publishing until the full lane is green on that commit (recommended), or publish at once.
- The sentinel: only report, or also open fixes; where it runs and which agent command it uses ([references/sentinel.md](references/sentinel.md)). Start with `notify`; `push` comes after ten fixes merged unedited.
- Which of the new checks to add now.

List everything else under "I will do this unless you object", one line each: the budget, the schedule, health as a report without a minimum ([references/health.md](references/health.md)), code owners for check configs.

Done when the user has answered, and stop here when the answer is to stop.

## 5. Plan

Write the draft `lanes.json` outside the repo and run it with `lanes.mjs --config <draft>` on a typical diff: checks that run together slow each other, so a sum of single times is too low.

Show a table with one row per check: lane, command on a diff, command on the whole repo, what triggers it, measured time. Below it: the expected verdict (start-up and install from step 1 plus the draft's run), what moves out of the fast lane and which full-lane run still covers it, the two or three health metrics if health is in, and the order of changes from step 6. Say that the health report ends with a link to this skill and that `"credit": false` removes it.

Done when the user says go.

## 6. Build

Only the parts the user chose. One change per slice, each by the project's own commit and review rules. Read [references/platforms.md](references/platforms.md) before writing pipeline files.

1. **Fast lane.** Copy `scripts/` into the project: `ci/`, or `lanes/` when the project already has a `ci/`; then change the path in the templates and in `runAll`. Write `ci/lanes.json` from [assets/lanes.example.json](assets/lanes.example.json), ignore `reports/` in git, add the pipeline from [assets/github/](assets/github) or [assets/gitlab/](assets/gitlab). `node ci/lanes.mjs --list` prints what a diff would run. Keep the old jobs required and run both until they agree on ten changes (with few changes: on the planted breaks of step 7); then make the lane required and delete the old jobs. A project with Nx, Turborepo, Bazel, Pants or Gradle keeps it as the engine: one check calls its affected command.
2. **Full lane** on its schedule, skipping a commit that is already green. When a push to the trunk publishes a release, the release waits for this lane from the same change on: otherwise what left the fast lane ships untested.
3. **Protection.** Code owners for the pipeline files, `ci/` and every linter and test config, so a red check is fixed in the code.
4. **Sentinel** in `notify`, then in the mode the user chose.
5. **New checks** from step 2, one rule per change. A rule with old violations starts on the diff or on a baseline that only shrinks.
6. **Speed**, while the verdict is over budget: [references/speed.md](references/speed.md), top to bottom.
7. **Merge flow**: the queue decision and the files where changes collide ([references/merge-flow.md](references/merge-flow.md)).

Done when each slice is merged, or the user stopped at a slice.

## 7. Prove

Green shows nothing until red was seen. On a scratch branch:

- plant one violation per blocking check: the fast lane goes red and names that check;
- change only a document: checks that do not read documents are skipped;
- delete a source file, then change a lock file: tests and then every check run on the whole repo;
- break the trunk of a throwaway fork or a test branch listed in `sentinel.branches`: the issue opens, and closes after the next green run.

After 20 verdicts on the new pipeline, compare and fill [assets/report.md](assets/report.md) for whoever pays for the project:

```
node <skill>/scripts/stats.mjs --trunk <branch> --since <switch date> --against <the saved JSON>
```

The set of checks changed between the two windows: the report says so, and lists what left the fast lane and where it runs now.

Done when every blocking check was seen red and the report has measured numbers only.

## Rules that hold in every step

- **Fail closed.** No diff base, an empty diff in CI, a deleted file, an unknown config key, a check that crashed: the lane runs more or goes red.
- **A speed-up keeps its checks.** Whatever leaves the fast lane runs in the full lane.
- **One command everywhere.** Hooks, agents, people and CI call `ci/lanes.mjs`, so a red pipeline can be repeated locally with the same line.
- **Checks are fixed in code.** Suppressions, baselines and check configs change only with an owner's approval.
