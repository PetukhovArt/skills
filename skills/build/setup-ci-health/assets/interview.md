# Interview decisions

For pipeline improvements, put the measurements and map in the plan. Give its path and open with the current wait, achievable wait, main obstacle and recommendation in one or two sentences. Label estimates and local timings. Explain lane terms at first use. Show at most one table before the questions, the recommendations from step 4.

Write the actionable question once, in the title shown to the user. Hide the explanation, options and conversation. Can a reader tell what would change, for which cases and at what cost? Include the deciding constraint, such as a time limit, when it drives the choice. Replace "such requests", "this option" and "the full set" with their concrete meaning. Keep worker count, test selection, build creation and publication as distinct decisions.

Immediately below the heading, give the current behavior, proposed change and reason. Label timings by scope and environment even inside options. A test duration in a stripped pipeline cannot stand in for the wait on a normal request. When evidence is incomplete recommend a reversible trial before retiring protection.

Start with scope when it is open. For speed work, use the user's existing target or offer the bold target, the safe target or a stop after measurement. Separate the selected goal from estimates. If a reply such as "affected tests" fits both plans, record the technique and ask what wait to aim for. Accept an explicit preference for improvement without a numeric limit.

For a timing decision with missing evidence, offer improvements supported by the map, further measurement or stop. For further measurement, return to the missing evidence in steps 1 to 4.

Keep a decision tree. Look up facts yourself and settle measurable differences with the smallest experiment that distinguishes the options. Ask only about trade-offs the user owns that change the plan. Decide a reversible implementation detail only when evidence favors one option and the choice leaves scope, permissions, policy and cost unchanged. Record the reason.

Use the harness's question tool when available. Otherwise ask in chat. Complete one branch before opening the next. Keep unrelated setup reports separate from the question.

Give each decision a unique question number. Keep it through clarification and resumption. If a separate decision comes up, give it a new number and keep the original open. Update only the rows the reply settles. A choice of host settles neither the publishing identity nor notification delivery.

When the user asks what a question means, walk through one concrete change in plain language. Show what CI observes, what it cannot determine and what the author sees under each option. For [Health](../references/health.md#choose-metrics-from-evidence), distinguish a note, a score deduction and a merge block. If the proposed signal cannot support the decision, withdraw that option before asking again.

Apply a changed priority only to the trade-off it addresses. If the user no longer cares about style, separate formatting from checks for defects. Where removing a tool would shift a check to review, put that consequence in the question. For example, "Keep the pre-commit check for unintended writes to shared data, or ask reviewers to catch them manually?"

Treat a card mockup as layout feedback. Keep agreed rules even when the example omits them. Approval of a preview alone does not authorize implementation, publishing a branch or opening a change request.

If a reply raises other issues but skips the question, answer those issues and return to the same decision. When a user declines an optional rule, omit it entirely, including any warning or penalty. If they defer, preserve current behavior and record what remains open. Never select a recommendation because the user did not answer.

"Check first" permits the check. If the user explicitly says "replace it if these checks pass", record the conditions and attach the results. Otherwise present the results and ask whether to replace, split or retain. Never turn a successful experiment into permission.

Before reopening a speed decision, compare the [whole verdict](../references/targets.md#2-compute-the-floor) with the agreed limit. A faster job alone does not justify a switch. If no safe option fits, show the gap and propose a probe or ask about changing the constraint. Keep required checks and the original scope until a change is approved.

When new evidence undermines a decision, mark only the affected rows for reconsideration. Explain the changed premise. Keep the earlier decision visible until the user replaces it. On resume, close resolved questions and continue at the first remaining decision with its prerequisites met.

Number questions as you go. Use the user's language. Cite the measurement or file and line behind each claim and label estimates. For an unknown fact or permission to change a constraint, ask directly without weights. State what stays in force if the user declines.

Rank only feasible alternatives. Explain how the first option meets the agreed constraints. If timing is unverified, recommend a measurement before adoption. Percentages express preference among feasible options and sum to 100. Put the recommendation first so "1" accepts it for this question alone.

Never fill a second slot with an unsupported alternative. A slow file alone justifies neither deletion nor a particular split. [Compare the costs and coverage](../references/test-deslop.md#find-the-cost) first. If a probe needs approval, ask only for that approval. For example, "May we use a CI runner to compare splitting `checkout.test` with reducing repeated setup while keeping all cases?"

## Example of one turn

> ❓ **Q1. Should we aim for a 90-second or 3-minute median wait for pull request checks, or stop after measurement?**
>
> **Use case.** A developer waits 12 minutes for a verdict on a typical change (step 2, median).
>
> **Problem.** The benchmark takes 9 minutes and reinstalling packages takes 90 seconds (step 2, critical path). Moving the benchmark means a regression may surface after merge.
>
> **Options**
> 1. **Aim for 90 seconds (estimate), 65% ➡️ recommended.** Move the benchmark after merge, reuse packages and alert the team on failure. This saves the most time and requires maintaining the cache and alerts.
> 2. **Aim for 3 minutes (estimate), 25%.** Move only the benchmark. Setup stays simple and each change still pays for installation.
> 3. **Stop after measurement, 10%.** Keep the benchmark before merge and the current wait.

## After a faster probe

If the target is under 2 minutes per request and all unit tests took 4 minutes in an isolated run, keep the agreed affected-test plan. Report the improvement and measure the remaining path. Skip a repeat vote. The probe proves neither that the plan meets the target nor that the limit is impossible.

Reopen the choice when comparable evidence changes the trade-off. For example:

> ❓ **Q4. Is running all unit tests on every merge request worth 25 extra seconds within our 3-minute median target?**
>
> Our target is a median below 3 minutes from pipeline creation to verdict. After fixing startup, five matched requests on normal runners had a median wait of 2 min 35 s with all tests and 2 min 10 s with affected tests. Both include setup and builds.
>
> 1. **Run all unit tests, 80% recommended.** The measured median fits and every request runs the full unit suite.
> 2. **Keep affected tests, 20%.** Save 25 seconds at the median. A missed dependency may delay detection until the full run after merge.

## Asking for a narrow exception

When a required full run conflicts with the limit and the team must decide whether to relax it, name the exact exception in the title.

> ❓ **Q5. May we relax the pipeline target of under 2 minutes to run all tests on dependency or shared configuration changes?**
>
> Changes to these files can affect every test. In the trial, the tests alone took 4 minutes. If you decline, we keep the limit and full coverage, mark the target unmet and investigate other ways to shorten the run.
