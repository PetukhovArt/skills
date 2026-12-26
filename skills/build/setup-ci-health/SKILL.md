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

Deliver one verified CI setup for the agreed scope. Use the [handoff](assets/report.md) as the plan and evidence record. Keep it outside the repo unless the team has a place for it. Track each change, approvals, proof, gaps and resumption steps there. The team owns ongoing operation.

**Route by the user's request before discovery.** For Sentinel alone on existing CI, check only the access its integration needs. Follow [Sentinel setup](references/sentinel-setup.md), use the [interview rules](#5-ask) for open decisions and finish with the same handoff. Skip timing, Health and lane changes. Otherwise start below.

Run commands from the project root. `<skill>` is the folder containing this file. The bundled scripts need Node 20+ and no packages. Local Node availability and the CI runner language are separate decisions.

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

## 5. Ask

For pipeline improvements, put the measurements and map in the plan. Give its path and open with the current wait, achievable wait, main obstacle and recommendation in one or two sentences. Label estimates and local timings. Explain lane terms at first use. Show at most one table before the questions, the recommendations from step 4.

Start with scope when it is open. Offer the bold target and what it takes, the safe target with a smaller change, or stop here. If the user already chose the scope, start with the first open decision it leads to.

For a timing decision with missing evidence, offer improvements supported by the map, further measurement or stop. For further measurement, return to the missing evidence in steps 1 to 4.

Keep a decision tree. Look up facts yourself and settle measurable differences with the smallest experiment that distinguishes the options. Ask only about trade-offs the user owns that change the plan. Decide a reversible implementation detail only when evidence favors one option and the choice leaves scope, permissions, policy and cost unchanged. Record the reason. Scope and permission to proceed always belong to the user.

Ask **exactly one question about one decision per turn**, using the harness's question tool if available, otherwise in chat. Show only the current question with its context and options. Wait for an explicit answer. Silence leaves the choice open. If the user asks for clarification, explain the current choice and keep it open. Apply everything the reply settles, drop irrelevant branches and finish the current branch before opening another. Ask only unresolved questions whose prerequisites are settled.

For an unknown recipient or other open fact, ask directly without options or percentages. For decisions present the use case, problem and options with trade-offs in the user's language. Follow the [example turn](assets/interview.md). Number questions as you go. Cite the measurement or file and line behind each claim and label estimates. Percentages express your recommendation, sum to 100 and reflect the trade-offs. Put the recommended option first so "yes" or "1" accepts it for this question alone.

Possible branches to explore individually, only when in scope:

- What may leave the wait for a change: builds, other operating systems, benchmarks, end-to-end tests. The price is that a break is found after the merge.
- For a release from the trunk, recommend waiting for checks on that commit. Explain the risk of publishing immediately.
- [Sentinel setup](references/sentinel-setup.md) including trigger, host, authority and escalation.
- [Health](references/health.md) metrics, custom rules and optional presentation. Also confirm any proposed changes to AI review or agent instructions.
- If CI lacks Node, choose between a [port in a language the team uses](references/porting.md#choosing-the-language) and [adding Node](references/platforms.md#a-project-without-node). Check which selected features the port can support before recommending it.
- A slow tool: replace it and remove it from the repo, keep it in the full lane for the few rules the new one lacks, or leave it. Give both times and name the rules that would go.
- Which of the new checks to add now.

If the user chooses **Stop**, provide any saved evidence path and end immediately.

Otherwise close with **Settled** (each choice and a one-line reason, marking defaults "decided by the agent") and **Open** (each unresolved choice and what it waits on). Include the other targets, budget, schedule, [health report](references/health.md) without a minimum and code owners where relevant. Pause if a decision in scope is still open.

Carry the settled choices into the plan. Implementation needs a separate go on that plan.

## Plan, approve and implement

- **Existing pipeline.** Follow [targeted edits](references/platforms.md#targeted-edits) with the project's jobs.
- **New lanes.** Follow [plan, build and proof](references/rollout.md) using the [configuration template](assets/lanes.example.json). For Node copy [lanes.mjs](scripts/lanes.mjs) and [forge.mjs](scripts/forge.mjs). For a port run [conformance](scripts/conformance.mjs). Adapt [GitHub fast](assets/github/fast-lane.yml), [GitHub full](assets/github/full-lane.yml) or [GitLab lanes](assets/gitlab/lanes.yml). Address measured [speed losses](references/speed.md) first.
- **Sentinel within either scope.** Follow [setup and proof](references/sentinel-setup.md). Use [sentinel.mjs](scripts/sentinel.mjs) for read-only inspection or the [issue driver](references/sentinel.md). Only for that driver, adapt the [GitHub trigger](assets/github/sentinel.yml) or GitLab schedule and the [repair brief](scripts/fixer-brief.md) when authorized.

Finish after applicable scratch probes. For speed changes include a [timing comparison](references/rollout.md#timing-comparison). Mark unverified steps pending and hand off exact verification instructions. Do not wait for future traffic.

## Rules that hold in every step

- **Fail closed.** Widen checks when the diff is unreliable. Fail on invalid configs, crashed blocking checks and missing bases for `diffOnly`.
- **A speed-up keeps its checks.** Whatever leaves the fast lane runs in the full lane.
- **One command everywhere.** Use the selected runner command for the same lane locally and in CI. Where the runtime is unavailable, use the project's native checks and verify the lane in CI.
- **Checks are fixed in code.** Suppressions, baselines and check configs change only with an owner's approval.
