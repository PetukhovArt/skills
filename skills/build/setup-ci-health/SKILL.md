---
name: setup-ci-health
description: Sets up faster CI, project-specific Health cards and optional automated incident response, or adds Sentinel to existing CI.
disable-model-invocation: true
---

# Setup CI health

- **Fast lane** gives the verdict a change waits for. Its **budget** covers the checks that its diff can break.
- **Full lane** checks the whole trunk and runs the builds on a schedule or on each push. It catches failures such as two changes that pass separately and fail together.
- **Health** shows the checks and quality metrics behind a score from 0 to 10 on each pull or merge request.
- **Sentinel** watches required branch checks, alerts a person or verifies a repair within agreed permissions.

Set up and prove the agreed changes once. The team owns ongoing operation and tracking. Keep the plan and evidence outside the repo unless the team has a place for them.

Run commands from the project root. `<skill>` is the folder containing this file. The bundled scripts need Node 20+ and no packages. Local Node availability and the CI runner language are separate decisions.

## 1. Check access

```
node <skill>/scripts/preflight.mjs
```

On a self-hosted forge set `FORGE=github` or `FORGE=gitlab` as appropriate. Without local Node, check the same access by hand with Git and the forge CLI or UI. Check history, CI config, trunk, runs, logs, merged changes, issues and rights to push and change CI settings.

- **Missing**: explain the effect and the sign-in command. Never ask for a token in chat. Recheck after sign-in. Continue independent work.
- **Access stays missing**: continue with the available evidence. For a CI service without an adapter, use [other forges](references/platforms.md#other-forges) for measurement, pipeline integration and notifications.
- **Limited**: the developer can own setup without admin rights. Complete accessible work and prepare a [maintainer request](references/sentinel-setup.md#handoff) for each privileged step.

**Sentinel only** on existing CI: use [Sentinel setup](references/sentinel-setup.md) now. Apply the interview rules in step 5 to its open decisions. Skip unrelated access, measurements, Health and lane changes. Finish with its own proof and handoff.

## 2. Measure

When Node and the forge adapter can read CI runs and merged changes, save the baseline outside the repo:

```
node <skill>/scripts/stats.mjs --trunk <branch> --out <file outside the repo>
```

Use the trunk from step 1. With no request runs, the script measures pushes to the trunk. Use `--workflow <file or pipeline name>` to isolate the verdict from releases. Keep the JSON intact for step 8. Record the source, filters and window alongside it.

If the script cannot collect a baseline, save the [manual measurements](references/platforms.md#other-forges) instead. With no accessible runs, time the checks locally and label the results local. Mark unavailable CI metrics and the evidence needed to measure them.

For a timed verdict, [split the critical path](references/targets.md#1-split-the-critical-path) into losses and work. If more than a fifth of verdicts are red, inspect three failed logs or all available if fewer. Put a broken pipeline step or lost runner first in the plan.

Done when the baseline and its gaps are saved, every known part of the path is classified and frequent failures have a cause or a named evidence gap.

## 3. Map

Identify the product, architecture, toolchain, critical behavior, conventions and past regressions from code, docs and history. Use those findings to [design Health](references/health.md) and reduce repeat review work.

Read the CI config and includes, hooks, task runner, lock files, branch rules, merge method and release flow. For each release triggered by a trunk push, record whether publishing can proceed while checks on that commit are red.

Make one row per check with what it catches, where it runs, [how it follows the diff](references/checks.md#how-a-check-follows-the-diff), whole-repo time and typical diff time. Use the most recent merged change of median size or a named representative diff if history is missing. Take whole-repo times from CI logs where available. Run remaining measurements one at a time in a disposable checkout with publishing disabled.

Then go over **every tool**, not only the checks: package manager, test runner, compiler and type checker, bundler, linters, formatters, import checker, container build, caches, and those that run only in a hook or an editor. Write down each one with its time. For one that sits on the critical path, takes over 10 s on the whole repo, or was cut down to a few files or moved out of CI because it is slow, look for a [faster replacement](references/checks.md#replacing-a-slow-tool) and measure both on this repo.

If the user has a `determinism-discovery` report, reuse its findings and fill the gaps below.

Hold the rows against [what a full set covers](references/checks.md#what-a-full-set-covers) and mark each kind present, missing or not needed here. For a missing kind worth having, [choose a tool](references/checks.md#choosing-a-tool) and try it; for architecture start from the [candidates by language](references/architecture.md). Map written rules and [recurring review themes](references/checks.md#review-work) to existing checks, proposed rules or review guidance.

Done when every check has all five fields or a reason for missing data, every kind has a mark, and each slow tool has a measured replacement or the reason it stays. Record any unavailable review history.

## 4. Judge

[Compute the floor and targets](references/targets.md) for verdict wait, unrelated failures, time the trunk stays red and runner time. Recommend the bold target where measurements support it. For each remaining loss cite the measurement or hard constraint that keeps it.

Recommend parts before the interview. Adjust these starting points with evidence from the project. Lead with what the team can skip.

| Part | Worth it when | Otherwise |
|---|---|---|
| Fast lane | p95 of the verdict is over two minutes, and the floor is well below it | keep the pipeline and skip only checks unaffected by document changes |
| Full lane on a schedule | something leaves the fast lane, or changes that were green apart break the trunk | the pipeline on each push to the trunk is the full lane |
| Hourly schedule | several merges a day | on each push to the trunk, heavy jobs nightly |
| Sentinel | broken or missing branch checks cost time, or the user requested it | keep existing alerts |
| Health on every request | choose applicable base and project metrics | keep the card and identify unavailable evidence |
| Merge queue | the [queue capacity and failure history](references/merge-flow.md#the-queue-decision) justify it | leave the queue unchanged |
| Loss taken out of the critical path | the floor is well below today's wait | hold today's number |
| Replacing a slow tool | step 3 measured a faster one that covers what the team needs | the old tool stays, and the report says what holds it |
| New checks | step 3 found a missing kind or a rule without a check | nothing |
| Release gate | a release can publish while the checks on its commit are red | nothing |

Done when each metric has today, safe and bold values, a hold decision or a documented gap. For each part record yes, no or the missing evidence that blocks a decision.

## 5. Ask

Save the measurements and map outside the repo, separately from the baseline JSON. Give the path and open with the current wait, achievable wait, main obstacle and recommendation in one or two sentences. Label estimates and local timings. Explain lane terms at first use. Show at most one table before the questions, the recommendations from step 4.

Interview the user **one decision at a time**. Start with scope. Offer the bold target and what it takes, the safe target with a smaller change, or stop here. If the user already chose the scope, start with the first open decision it leads to.

When timing evidence is missing, offer improvements supported by the map, further measurement or stop. For further measurement, return to the missing evidence in steps 1 to 4.

Keep a decision tree. Look up facts yourself and settle measurable differences with the smallest experiment that distinguishes the options. Ask only about trade-offs the user owns that change the plan. For an obvious implementation choice (roughly 75% confidence or more), record your decision and its reason. Scope and permission to proceed always belong to the user.

Ask **exactly one question per turn**, using the harness's question tool if available, otherwise in chat. Show only the current question with its context and options. Wait for an explicit answer. Silence leaves the choice open. If the user asks for clarification, explain the current choice and keep it open. Apply everything the reply settles, drop irrelevant branches and finish the current branch before opening another. Ask only unresolved questions whose prerequisites are settled.

For an unknown recipient or other open fact, ask directly without options or percentages. For decisions use this format in the user's language. Number questions as you go. Cite the measurement or file and line behind each claim and label estimates. Percentages express your recommendation, sum to 100 and reflect the trade-offs. Put the recommended option first so "yes" or "1" accepts it for this question alone.

> ❓ **Q1. How far should we take the CI changes?**
>
> **Use case.** A developer waits 12 minutes for a verdict on a typical change (step 2, median).
>
> **Problem.** The benchmark takes 9 minutes and reinstalling packages takes 90 seconds (step 2, critical path). Moving the benchmark means a regression may surface after merge.
>
> **Options**
> 1. **Aim for 90 seconds (estimate), 65% ➡️ recommended.** Move the benchmark after merge, reuse packages and alert the team on failure. This saves the most time and requires maintaining the cache and alerts.
> 2. **Aim for 3 minutes (estimate), 25%.** Move only the benchmark. Setup stays simple and each change still pays for installation.
> 3. **Stop after measurement, 10%.** Keep the benchmark before merge and the current wait.

Possible branches to explore individually, only when in scope:

- What may leave the wait for a change: builds, other operating systems, benchmarks, end-to-end tests. The price is that a break is found after the merge.
- For a release from the trunk, recommend waiting for checks on that commit. Explain the risk of publishing immediately.
- [Sentinel setup](references/sentinel-setup.md) including trigger, host, authority and escalation.
- [Health](references/health.md) metrics, custom rules and optional presentation. Also confirm any proposed changes to AI review or agent instructions.
- If CI lacks Node, choose between a [port in a language the team uses](references/porting.md#choosing-the-language) and [adding Node](references/platforms.md#a-project-without-node). Check which selected features the port can support before recommending it.
- A slow tool: replace it and remove it from the repo, keep it in the full lane for the few rules the new one lacks, or leave it. Give both times and name the rules that would go.
- Which of the new checks to add now.

If the user chooses **Stop**, give the path of the saved measurements and end immediately.

Otherwise close with **Settled** (each choice and a one-line reason, marking defaults "decided by the agent") and **Open** (each unresolved choice and what it waits on). Include the other targets, budget, schedule, [health report](references/health.md) without a minimum and code owners where relevant. Pause if a decision in scope is still open.

Carry the settled choices into the plan. Implementation needs a separate go on that plan.

- **Existing pipeline only**: follow [targeted edits](references/platforms.md#targeted-edits) and finish there.
- **Lanes**: continue with steps 6 to 8.

## 6. Plan

Draft `lanes.json` outside the repo from the [example](assets/lanes.example.json) and [configuration rules](references/checks.md#writing-lanesjson). Check [inputs outside the dependency graph](references/checks.md#what-a-dependency-graph-cannot-see). Keep only selected checks and features. Omit `health` for report-only scoring. Include the agreed metrics.

In a disposable checkout of the typical change, measure the checks together so the timing includes contention:

```
node <skill>/scripts/lanes.mjs --config <draft> --base <parent commit> --reports <external folder>
```

Without local Node, use a Node-capable test environment or mark the run pending. Label the expected wait an estimate until the chosen runner has run on representative infrastructure.

Show one row per check with its lanes, diff and whole-repo commands, triggers and measured time. Include separate platform jobs. For each check leaving the wait, identify the full run that covers it. Give the expected verdict including setup, the chosen target and how much each change should save. Reconcile those savings with the gap to the target.

Include the approved scope, proposed order, owners and any [merge-flow advice](references/merge-flow.md). For health, name the metrics. The bundled report links to this skill unless `"credit": false`.

Save the plan next to the measurements with a status per change. Proceed only when the user approves the plan. On resumption verify the merged changes and continue at the first unfinished one within the approval.

## 7. Build

Follow the project's commit and review rules, one change per slice. Use only the selected parts. Before editing CI, read the [platform guidance](references/platforms.md) for the runner's shell, OS and triggers.

1. **Runner.** Use `ci/` if free, otherwise `lanes/` or another unused folder. Keep the approved `lanes.json` beside the runner. Use that folder in templates, `runAll`, code owners and local commands. Ignore generated `reports/` in Git.
   - For Node, copy `lanes.mjs` and `forge.mjs` from `<skill>/scripts/`.
   - For a [port](references/porting.md), include the helpers its selected features require and [prove conformance](references/porting.md#proving-it) before rollout.
2. **Pipelines.** Adapt [GitHub fast](assets/github/fast-lane.yml) and [full](assets/github/full-lane.yml), [GitLab lanes](assets/gitlab/lanes.yml) or the project's own pipeline. Keep an existing affected-build tool as a check. Apply the agreed full-lane cadence and [release gate](references/platforms.md#a-release-waits-for-the-checks) if selected. Otherwise record any risk of publishing before checks finish.
3. **Switch.** Keep old required jobs while both pipelines run. Replay up to ten representative historical changes spanning common diff types. For a first pipeline or sparse traffic, use the [scratch probes](#8-prove) to cover missing cases. Require the new verdict and retire superseded jobs only after verifying the planned coverage and accounting for every difference.
4. **Protection.** Assign the agreed code owners for pipeline files, the runner folder and check configs.
5. **Sentinel.** When selected, [install and prove the chosen integration](references/sentinel-setup.md).
6. **Tool changes.** Apply the [chosen outcome for each tool](references/checks.md#replacing-a-slow-tool) separately.
7. **Quality.** Implement [new rules and shrinking baselines](references/checks.md#review-work), agreed review guidance and [one Health card per request](references/health.md).
8. **Speed.** While above target, address the largest [critical-path loss](references/speed.md) first. Measure each change and revert your change if comparable runs show no gain.

Update the saved plan after each slice. On a pause or stop, report the last completed slice and what remains. Prove the changes on scratch refs before handoff. Record any protected rollout steps still pending.

## 8. Prove

Use a scratch branch with publishing disabled. Record the expected and observed result of each applicable probe:

- For each blocking check, plant a violation that triggers it. In each assigned lane see the named failure, then green after correction. Trigger a full run explicitly for full-only checks.
- Change only a document. Verify that readers run and unrelated checks skip according to the configured triggers.
- Delete a matching source file, then separately change a `runAll` file. Verify [widening and its exceptions](references/checks.md#writing-lanesjson) in the fast lane.
- Verify the same Health card updates from failing to passing on the scratch request. Include any Sentinel proof in the handoff.

### Timing comparison

Use available comparable runs or scratch probes now. Fill [the report](assets/report.md). For a saved stats JSON and comparable CI runs, repeat the baseline filters for the new window:

```
node <skill>/scripts/stats.mjs --trunk <branch> --since <switch date> --against <baseline JSON>
```

For manual or local measurements repeat the same method. With no comparable baseline, report absolute results only. List changes in coverage and give evidence for missed targets.

### Lane budget and completion

[Set the fast-lane budget](references/targets.md#5-hold-what-was-reached) from runner times.

Hand off the measured results, sample sizes and remaining gaps. Mark blocked probes pending with an owner and specific verification step. Never wait for new traffic or start a recurring audit.

## Rules that hold in every step

- **Fail closed.** Widen checks when the diff is unreliable. Fail on invalid configs, crashed blocking checks and missing bases for `diffOnly`.
- **A speed-up keeps its checks.** Whatever leaves the fast lane runs in the full lane.
- **One command everywhere.** Use the selected runner command for the same lane locally and in CI. Where the runtime is unavailable, use the project's native checks and verify the lane in CI.
- **Checks are fixed in code.** Suppressions, baselines and check configs change only with an owner's approval.
