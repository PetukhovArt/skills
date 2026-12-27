# Interview decisions

For pipeline improvements, put the measurements and map in the plan. Give its path and open with the current wait, achievable wait, main obstacle and recommendation in one or two sentences. Label estimates and local timings. Explain lane terms at first use. Show at most one table before the questions, the recommendations from step 4.

For a consequential choice, state the use case, observed result, test environment and unresolved risk before the options. Distinguish a probe from a normal pipeline. A recommendation percentage expresses preference only. When evidence is incomplete recommend a reversible trial before retiring protection.

Start with scope when it is open. Offer the bold target and what it takes, the safe target with a smaller change, or stop here. If the user already chose the scope, start with the first open decision it leads to.

For a timing decision with missing evidence, offer improvements supported by the map, further measurement or stop. For further measurement, return to the missing evidence in steps 1 to 4.

Keep a decision tree. Look up facts yourself and settle measurable differences with the smallest experiment that distinguishes the options. Ask only about trade-offs the user owns that change the plan. Decide a reversible implementation detail only when evidence favors one option and the choice leaves scope, permissions, policy and cost unchanged. Record the reason.

Use the harness's question tool when available. Otherwise ask in chat. Show only the current question with its context and options. If the user asks for clarification, explain the current choice and keep it open. Apply everything the reply settles, drop irrelevant branches and finish the current branch before opening another. Ask only unresolved questions whose prerequisites are settled. A clarification is not consent. If the reply also selects an option, keep that choice and answer the clarification before the next question. If a probe changes the recommendation, say which earlier assumption failed and revisit only affected decisions.

For an unknown recipient or other open fact, ask directly without options or percentages. For decisions present the use case, problem and options with trade-offs in the user's language. Number questions as you go. Cite the measurement or file and line behind each claim and label estimates. Percentages express your recommendation, sum to 100 and reflect the trade-offs. Put the recommended option first so "yes" or "1" accepts it for this question alone.

## Example of one turn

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
