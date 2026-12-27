# Test Deslop

Audit the existing suite once during CI assessment, including unchanged tests. Keep discovery read-only. The output is a list of supported actions and open questions in the [handoff](../assets/report.md). A finding does not authorize an edit.

## Find the cost

Inventory suites, jobs, test files and shared fixtures from runner discovery, project config and CI reports. Include tests that run only locally or on a schedule. If no suite exists, record the gap and propose a first check for the highest-risk behavior. If access is incomplete, state the inspected scope and what remains unknown.

Separate time waiting for a verdict from total runner time. Where the runner exposes phases, separate setup, collection and imports, test bodies, retries and teardown. Parallel worker times can exceed wall time. When collection dominates, compare a lighter import path or fixture with the same assertions before estimating savings from fewer cases.

Scan the inventory for overlap and review high-cost files, repeated setups, high-risk boundaries and a sample of cheaper cases. Give the sample size, denominator and selection method. Use source and history when timings or coverage are unavailable. Do not extrapolate deletions or savings from a sample.

If one file holds the verdict, check what each case repeatedly constructs. Compare the unchanged suite with a cheaper isolated fixture and, where the runner schedules files independently, a trial split. Keep case identities, assertions and worker capacity fixed. Check for shared state, duplicated startup and contention with other jobs. Measure the slowest worker and the whole verdict. Dividing file time by the number of proposed parts cannot predict the gain. Without comparable runs leave the split and its size undecided.

## Identify the behavior

For each candidate, cite the test and assertion by path and line. Name the input, observable result, and realistic change that should make it fail. Ask whether it would still pass if only the implementation changed. Compare with tests at the public boundary, including those outside the file.

| Evidence | Proposed action |
|---|---|
| A real regression, unique boundary, invariant, failure mode or costly edge case | Keep the protection. Optimize setup or scheduling if expensive. |
| A mock supplies the answer, expected data comes from the implementation, or an unrelated exception satisfies the assertion | Repair the false guarantee. Demonstrate the missed failure. |
| A private detail changes while behavior stays stable | Move the assertion to the public interface unless the interaction itself is a contract. |
| Several examples protect distinct inputs with identical setup | Share setup or use a case table. Preserve each distinct result. |
| Another case already catches the same break under the same conditions | Name the surviving case and propose consolidation or removal if the evidence supports it. |
| A fixture or snapshot appears unused | Check discovery, generated names and runtime consumers. Keep it if use is uncertain. |

A test's author, age, runtime, pass streak, line coverage or lack of a recorded reason cannot justify removal. Treat matching coverage and mutation results as leads. Two tests can execute the same lines and check different outcomes. Even when the user suggests deleting a file, identify which behaviors would lose protection. Exclude deletion from the options while unique or unexamined cases remain.

## Agree and prove

1. Show the proposed batch, expected gain, remaining protection and uncertainty. Ask one question about cleanup scope only when there are candidates. Offer audit only. Record explicit approval for the named edits separately from selecting a speed target. Leave declined or unresolved tests intact. The implementation plan still needs approval.
2. In an isolated checkout establish the original result. Replay a known regression or introduce one small, behavior-changing fault at the boundary. Show which tests detect it. For a false guarantee, show that the old assertion misses it and the replacement detects it. Keep fault injection out of published changes.
3. For each removal verify a surviving test detects the same fault for the right reason. Check all proposed removals together so candidates cannot substitute for each other. Restore the correct behavior and run the affected suite and its required checks. Keep the original test if evidence is missing or protection is lost. Never weaken a gate, suppression or baseline to make cleanup pass.
4. Isolate cleanup from runner migrations and lane changes. Compare equivalent workloads on the same product revision, runner, concurrency and cache state. Record actual verdict and runner time separately. Claim speed gains only from measurements. Report readability gains separately. Never score Health by test count or number removed.

Example: a service must reject an expired token. A test expecting any exception may pass because its fixture omits a required field. Supply an otherwise valid token, check the expiry error and temporarily bypass the expiry check. A retained test must fail on that bypass even after the whole cleanup batch.

## Prevent recurrence

Offer a project-native review rule for new tests. Require the author to name a contract or regression, the failure the test would catch and why existing cases are insufficient. Prefer extending a case table to repeating setup. Check deterministic rules in CI only after proving them against a violation and a valid control. Leave semantic duplicates to review. Apply agent or reviewer guidance only with agreement.

The setup ends with the evidence and handoff. Sentinel never edits tests to recover a failing branch.
