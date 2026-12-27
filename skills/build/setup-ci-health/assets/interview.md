# Interview decisions

For pipeline improvements, put the measurements and map in the plan. Give its path and open with the current wait, achievable wait, main obstacle and recommendation in one or two sentences. Label estimates and local timings. Explain lane terms at first use. Show at most one table before the questions, the recommendations from step 4.

Read the question heading in isolation. Can the user tell which job or behavior will change, when it runs and what they must decide? Replace ambiguous labels such as "the full set" with a concrete noun. Keep worker count, test selection, build creation and publication as distinct decisions.

Immediately below the heading, give the current behavior, proposed change and reason. Label timings by scope and environment even inside options. A test duration in a stripped pipeline cannot stand in for the wait on a normal request. When evidence is incomplete recommend a reversible trial before retiring protection.

Start with scope when it is open. Offer the bold target and what it takes, the safe target with a smaller change, or stop here. If the user already chose the scope, start with the first open decision it leads to.

For a timing decision with missing evidence, offer improvements supported by the map, further measurement or stop. For further measurement, return to the missing evidence in steps 1 to 4.

Keep a decision tree. Look up facts yourself and settle measurable differences with the smallest experiment that distinguishes the options. Ask only about trade-offs the user owns that change the plan. Decide a reversible implementation detail only when evidence favors one option and the choice leaves scope, permissions, policy and cost unchanged. Record the reason.

Use the harness's question tool when available. Otherwise ask in chat. Complete one branch before opening the next. Keep unrelated setup reports separate from the question.

After each reply update the existing decision row. Keep the question number for clarification. If the reply also selects an option, record the choice and answer the clarification before advancing. Record each permission separately. A choice of host settles neither the publishing identity nor notification delivery.

"Check first" permits the check. If the user explicitly says "replace it if these checks pass", record the conditions and attach the results. Otherwise present the results and ask whether to replace, split or retain. Never turn a successful experiment into permission.

When new evidence undermines a decision, mark only the affected rows for reconsideration. Explain the changed premise. Keep the earlier decision visible until the user replaces it. On resume, close resolved questions and continue at the first remaining decision with its prerequisites met.

For an unknown recipient or other open fact, ask directly without options or percentages. For decisions present the use case, problem and options with trade-offs in the user's language. Number questions as you go. Cite the measurement or file and line behind each claim and label estimates. Percentages express your recommendation, sum to 100 and reflect the trade-offs. Put the recommended option first so an unqualified "yes" or "1" accepts it for this question alone.

## Example of one turn

> ❓ **Q1. Which changes should we make to shorten CI on pull requests?**
>
> **Use case.** A developer waits 12 minutes for a verdict on a typical change (step 2, median).
>
> **Problem.** The benchmark takes 9 minutes and reinstalling packages takes 90 seconds (step 2, critical path). Moving the benchmark means a regression may surface after merge.
>
> **Options**
> 1. **Aim for 90 seconds (estimate), 65% ➡️ recommended.** Move the benchmark after merge, reuse packages and alert the team on failure. This saves the most time and requires maintaining the cache and alerts.
> 2. **Aim for 3 minutes (estimate), 25%.** Move only the benchmark. Setup stays simple and each change still pays for installation.
> 3. **Stop after measurement, 10%.** Keep the benchmark before merge and the current wait.

## Reopening a decision after a probe

> ❓ **Q4. Should each merge request run all unit tests or only tests affected by the diff?**
>
> We chose affected tests because the full unit suite took 30 minutes. After fixing a startup delay, the full suite took 6 minutes in one isolated run. The normal pipeline also builds the app. Its total wait is still unknown.
>
> 1. **Try all unit tests in the normal MR pipeline, 80% recommended.** This keeps regression detection before merge. Check the actual wait before switching.
> 2. **Keep the affected-test plan, 20%.** Small changes may finish faster. An incomplete dependency graph could delay detection until the full run after merge.
