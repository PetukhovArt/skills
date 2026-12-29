---
name: setup-ci-health
description: Sets up and verifies CI improvements with project-specific Health cards, faster checks and optional Sentinel monitoring.
disable-model-invocation: true
---

# Setup CI health

- **Fast lane** gives the verdict a change waits for. Its **budget** covers the checks that its diff can break.
- **Full lane** checks the whole trunk and runs the builds on a schedule or on each push. It catches failures such as two changes that pass separately and fail together.
- **Health** shows the checks and quality metrics behind a score from 0 to 10 on each pull or merge request.
- **Sentinel** watches required branch checks, alerts a person or verifies a repair within agreed permissions.

Deliver one verified CI setup for the agreed scope. Use a single [plan and handoff](assets/report.md) outside the repo unless the team has a place for it. Link measurements and probes there. Keep current decisions, approvals and the next open question only in the plan. The team owns ongoing operation. Keep Sentinel as a selectable part of this setup so it shares the same branch rules, checks and handoff. Include the Health card in every pipeline rollout. If the user declines a required change, leave it pending and keep the existing pipeline intact.

**Route by the user's request before discovery.** For Sentinel alone on existing CI, check only the access its integration needs. Follow [Sentinel setup](references/sentinel-setup.md), use the [interview rules](#5-ask) for open decisions and finish with the same handoff. Skip timing, test cleanup, Health and lane changes. Otherwise start below.

Run commands from the project root. `<skill>` is the directory of the invoked `SKILL.md`. Resolve it once from the active installation. Verify that `references/test-deslop.md` and `scripts/preflight.mjs` exist there before using the bundle. Never mix files from different installations. The bundled scripts need Node 20+ and no packages. Local Node availability and the CI runner language are separate decisions.

## 1. Check access

```
node <skill>/scripts/preflight.mjs
```

Use [preflight](scripts/preflight.mjs) to check access. On a self-hosted forge set `FORGE=github` or `FORGE=gitlab` as appropriate. Without local Node, check the same access by hand with Git and the forge CLI or UI. Check history, CI config, trunk, runs, logs, merged changes, issues and rights to push and change CI settings.

- **Missing**: explain the effect and the sign-in command. Never ask for a token in chat. Recheck after sign-in. Continue independent work.
- **Access stays missing**: continue with the available evidence. For a CI service without an adapter, use [other forges](references/platforms.md#other-forges) for measurement, pipeline integration and notifications.
- **Limited**: the developer can own setup without admin rights. Complete accessible work and prepare a [maintainer request](references/sentinel-setup.md#handoff) for each privileged step.

## 2 to 4. Assess the pipeline

Follow [measurement, mapping and recommendations](references/assessment.md). Use [stats.mjs](scripts/stats.mjs) where available and keep its baseline intact. Match the product's regressions, standards and recurring review work to [checks](references/checks.md), [architecture tools](references/architecture.md) and [Health metrics](references/health.md). Set [targets](references/targets.md) using the evidence available. Check [merge flow](references/merge-flow.md) only where it changes the plan.

Always [audit the existing test suite](references/test-deslop.md) during pipeline assessment, even for fast CI and targeted edits. Record cost, unique protection and any gaps before recommending changes.

Before the first recommendation, [check the evidence](references/assessment.md#before-the-interview). Resolve facts with safe probes first. If a probe needs permission, ask just for that permission. Keep unverified options conditional and state what would settle them.

Before asking about Health, show what [project rules, review threads and past regressions](references/checks.md#project-evidence) add to the base checks. Record gaps for inaccessible sources. Pipeline timings alone cannot establish the project's quality risks.

## 5. Ask

The user decides scope and permissions. Ask **exactly one question about one decision per turn**. Put the decision in the question title itself. Name the action, the affected changes and the constraint or trade-off that makes the choice matter. The title must stand alone with the options and prior messages hidden. Follow the [interview format](assets/interview.md) and wait for an explicit answer. Clarification keeps the same question open. Before advancing, update the plan with exactly what the reply settled. On resume reconcile the plan with the latest answers and probe results before asking again.

For speed work, confirm the user's timing target before ranking options. Choosing a technique alone leaves the target open. Exclude options that violate an agreed limit or required coverage before assigning recommendation weights. If none fit, explain the gap and investigate it or ask explicitly about an exception. Apply this check again after every probe.

Possible branches to explore individually, only when in scope:

- What may leave the wait for a change: builds, other operating systems, benchmarks, end-to-end tests. The price is that a break is found after the merge.
- For each publishing trigger distinguish building an artifact from making it available. Recommend gating publication on the required checks for that commit. Explain the impact on each delivery path.
- [Sentinel setup](references/sentinel-setup.md) including trigger, host, authority and escalation.
- Which specific test changes to approve, if any. Present the evidence first. Ask separately about preventing future duplicates.
- Preview the [Health](references/health.md) card and confirm its metrics. Decide new blocking rules separately. Also confirm any proposed changes to AI review or agent instructions.
- If CI lacks Node, choose between a [port in a language the team uses](references/porting.md#choosing-the-language) and [adding Node](references/platforms.md#a-project-without-node). Check which selected features the port can support before recommending it.
- For a [tool replacement](references/checks.md#replacing-a-slow-tool), preserve the current enforcement point for uncovered rules. Name the behavior at stake in the question. A decision to switch tools gives no permission to drop checks or defer them until after merge.
- Which of the new checks to add now.

If the user chooses **Stop**, provide any saved evidence path and end immediately.

Before closing, reconcile the plan with the [assessment](references/assessment.md#before-the-interview) and [check inventory](references/checks.md#what-a-full-set-covers) for pipeline work, or the selected Sentinel scope. Account for omissions, approval and planned proof. Resolve newly uncovered decisions one at a time. Never bundle unrelated checks into one vote.

Match every policy change to an explicit answer or delegation. Summarize **Settled** (each choice and reason, marking implementation defaults "decided by the agent") and **Open** (each unresolved choice and what it waits on). Include applicable targets, budget, schedule, Health scoring policy and code owners. Resolve any open decision in scope before asking for implementation approval.

## 6 to 8. Plan, approve and implement

**6. Prepare the plan before requesting implementation.** For existing pipelines list the [targeted edits](references/platforms.md#targeted-edits). For new lanes prepare the [draft configuration](references/rollout.md#6-plan). For speed changes in either path, map each check to its command, trigger, time and fallback. Measure the selected checks together on a representative change, including setup and contention. If a probe needs permission, ask only for that probe. Label unavailable timings as estimates and resolve any gap that could change the selected approach.

Follow the user's [delivery choice](references/rollout.md#delivery-plan) and the project's branch and review rules. Count temporary drafts for timing, Health and other probes toward any PR or MR limit unless the user explicitly exempts them.

Reconcile the shared plan with the latest answers and evidence. Show the Health preview with pending calibration identified and include the [deployment decisions](references/sentinel-setup.md#agree-on-deployment) for any selected Sentinel. Separate evidence already collected from tests to run during rollout. Keep unverified rules in a trial. Present the plan and ask for explicit approval of the named changes before editing the project.

**7 and 8. Implement and verify the approved scope.**

- **Existing pipeline.** Follow [targeted edits](references/platforms.md#targeted-edits) with the project's jobs.
- **New lanes.** Follow [plan, build and proof](references/rollout.md) using the [configuration template](assets/lanes.example.json). For Node copy [lanes.mjs](scripts/lanes.mjs) and [forge.mjs](scripts/forge.mjs). For a port run [conformance](scripts/conformance.mjs). Adapt [GitHub fast](assets/github/fast-lane.yml), [GitHub full](assets/github/full-lane.yml) or [GitLab lanes](assets/gitlab/lanes.yml). Address measured [speed losses](references/speed.md) first.
- **Sentinel within either scope.** Follow [setup and proof](references/sentinel-setup.md). Use [sentinel.mjs](scripts/sentinel.mjs) for read-only inspection or the [issue driver](references/sentinel.md). Only for that driver, adapt the [GitHub trigger](assets/github/sentinel.yml) or GitLab schedule and the [repair brief](scripts/fixer-brief.md) when authorized.

Finish after applicable scratch probes. In progress updates and the handoff, lead speed results with the [agreed timing comparison](references/rollout.md#timing-comparison). Report Health publication separately. Mark unverified steps pending and hand off exact verification instructions. Do not wait for future traffic.

## Rules that hold in every step

- **Fail closed.** Widen checks when the diff is unreliable. Fail on invalid configs, crashed blocking checks and missing bases for `diffOnly`.
- **Preserve behavior.** Checks deferred from the fast lane run in the full lane. Only retire redundant cases through [approved cleanup with proof](references/test-deslop.md#agree-and-prove).
- **One command everywhere.** Use the selected runner command for the same lane locally and in CI. Where the runtime is unavailable, use the project's native checks and verify the lane in CI.
- **Checks are fixed in code.** Suppressions, baselines and check configs change only with an owner's approval.
