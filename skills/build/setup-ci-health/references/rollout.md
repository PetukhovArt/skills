# Roll out the selected lanes

## 6. Plan

Draft `lanes.json` outside the repo from the [example](../assets/lanes.example.json) and [configuration rules](checks.md#writing-lanesjson). Check [inputs outside the dependency graph](checks.md#what-a-dependency-graph-cannot-see). Keep only selected checks and features. Omit `health` for report-only scoring. Include the agreed metrics.

In a disposable checkout of the typical change, measure the checks together so the timing includes contention:

```
node <skill>/scripts/lanes.mjs --config <draft> --base <parent commit> --reports <external folder>
```

Without local Node, use a Node-capable test environment or mark the run pending. Label the expected wait an estimate until the chosen runner has run on representative infrastructure.

Show one row per check with its lanes, diff and whole-repo commands, triggers and measured time. Include separate platform jobs. For each check leaving the wait, identify the full run that covers it. Give the expected verdict including setup, the chosen target and how much each change should save. Reconcile those savings with the gap to the target.

Include the approved scope, proposed order, owners and any [merge-flow advice](merge-flow.md). For health, name the metrics. Only set `"credit": true` if the team wants the optional link to the skill repository.

### Delivery plan

Check the user's delivery instructions, project rules, target branch and any existing request for this task. Name planned work by outcome. Use request numbers only for real requests. When the user asks for one request, keep the full agreed scope together. Use ordered commits where appropriate, with separate checks and rollback steps for risky edits. Distinguish external setup and maintainer actions from repository changes.

Plan probes within the same request limit. Replay historical changes in disposable checkouts and use the approved request for live checks it can demonstrate. Distinguish replay timings from actual request pipelines. If a probe requires extra drafts, ask before pushing their branches. State how many, why, the runner load and the cleanup plan. Without approval, leave that proof pending and continue the other checks.

If the user and project leave the choice open, keep dependent edits together by default. Before proposing separate requests, explain what can be verified, merged and reverted independently and what the split costs. Respect restrictions on stacked branches. If a required step can only run after merge, identify it in the plan and resolve any conflict with the user before changing the delivery arrangement.

Record a status per change in the shared plan. Proceed only when the user approves the plan. On resumption check the current branch and published state, then continue at the first unfinished step within the approval.

## 7. Build

Verify each step separately within the agreed delivery plan. Use only the selected parts. Before editing CI, read the [platform guidance](platforms.md) for the runner's shell, OS and triggers.

1. **Runner.** Use `ci/` if free, otherwise `lanes/` or another unused folder. Keep the approved `lanes.json` beside the runner. Use that folder in templates, `runAll`, code owners and local commands. Ignore generated `reports/` in Git.
   - For Node, copy `lanes.mjs` and `forge.mjs` from `<skill>/scripts/`.
   - For a [port](porting.md), include the helpers its selected features require and [prove conformance](porting.md#proving-it) before rollout.
2. **Pipelines.** Adapt [GitHub fast](../assets/github/fast-lane.yml) and [full](../assets/github/full-lane.yml), [GitLab lanes](../assets/gitlab/lanes.yml) or the project's own pipeline. Keep an existing affected-build tool as a check. Apply the agreed full-lane cadence and [release gate](platforms.md#a-release-waits-for-the-checks) if selected. Otherwise record any risk of publishing before checks finish.
3. **Switch.** Keep old required jobs while both pipelines run. Replay up to ten representative historical changes spanning common diff types. For a first pipeline or sparse traffic, use the [scratch probes](#8-prove) to cover missing cases. Require the new verdict and retire superseded jobs only after verifying the planned coverage and accounting for every difference.
4. **Protection.** Assign the agreed code owners for pipeline files, the runner folder and check configs.
5. **Sentinel.** When selected, [install and prove the chosen integration](sentinel-setup.md).
6. **Tool changes.** Apply the [chosen outcome for each tool](checks.md#replacing-a-slow-tool) separately.
7. **Quality.** Verify [approved test cleanup](test-deslop.md#agree-and-prove) separately from lane changes. Implement [new rules and shrinking baselines](checks.md#review-work), agreed review guidance and [one Health card per request](health.md).
8. **Speed.** While above target, address the largest [critical-path loss](speed.md) first. Use the [timing comparison](#timing-comparison) for each change.

Update the saved plan after each step. On a pause or stop, report the last completed step and what remains. Prove the changes on scratch refs before handoff. Record any protected rollout steps still pending.

## 8. Prove

Use an authorized scratch branch with release publishing disabled. Apply the [delivery plan](#delivery-plan) before creating any remote probe. Record the expected and observed result of each applicable probe:

- For each blocking check, plant a violation that triggers it. In each assigned lane see the named failure, then green after correction. Trigger a full run explicitly for full-only checks.
- Change only a document. Verify that readers run and unrelated checks skip according to the configured triggers.
- Delete a matching source file, then separately change a `runAll` file. Verify [widening and its exceptions](checks.md#writing-lanesjson) in the fast lane.
- Verify the same Health card updates from failing to passing on the scratch request. Include any Sentinel proof in the handoff.

### Verify merge enforcement

For each claimed merge gate inspect the effective rules on the target branch, required status identity, revision and bypass permissions. With an authorized scratch request under the same policy, observe the merge status while the check is pending, after its named failure and after correction on the new revision. Confirm that specific blocker clears even if other approvals remain. Do not merge to test this.

If a failed check permits merge, record detection only. If enforcement cannot be verified, mark it pending. Provide the maintainer with the exact rule, affected branches and verification steps. Obtain approval before changing policy. A post-push check or a release gate alone cannot prevent merge.

### Timing comparison

Use available comparable runs or scratch probes now. Fill [the report](../assets/report.md). For a saved stats JSON and comparable CI runs, repeat the baseline filters for the new window:

```
node <skill>/scripts/stats.mjs --trunk <branch> --since <switch date> --against <baseline JSON>
```

Lead with whether the [selected target](targets.md#3-three-numbers-per-metric) was met, missed or remains unverified for the agreed population and statistic. Keep individual examples scoped to their change type and cache state. Report exceptions and missing samples.

Use the agreed start and end timestamps. The script times from run creation to the last selected job finish for timed verdicts. For pipeline completion use the pipeline finish timestamp. Check which waits a displayed duration excludes. Count queue time inside the interval once, even during unusual congestion. For example, 3 minutes queued before 80 seconds of execution misses a 2-minute creation-to-completion limit. If the user chose execution time alone, report the 80-second hit and the total wait separately.

Revert your speed change if comparable runs show no gain. For manual or local measurements repeat the same method. With no comparable baseline, report absolute results only. List changes in coverage and give evidence for missed targets.

### Lane budget and completion

[Set the fast-lane budget](targets.md#5-hold-what-was-reached) from runner times.

Hand off the measured results, sample sizes and remaining gaps. Mark blocked probes pending with an owner and specific verification step.
