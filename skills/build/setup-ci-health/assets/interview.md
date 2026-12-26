# Example of one interview turn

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
