---
"petukhovart-skills": minor
---

Walk through CI choices one question at a time in setup-ci-health. Show the trade-offs and recommendation for each decision, then use the answer to select the next question. Carry the agreed scope through rollout and verify each check in its assigned lanes. Report gaps when CI history is unavailable.

Set up a project-specific Health card on every change, prevent new debt and automate repeated review checks. Configure Sentinel independently of lane changes, verify required jobs and hand off missing permissions without waiting for future traffic.

Keep verdicts consistent across CI and Health, isolate incidents by trigger and workflow, verify the publisher identity and exclude optional jobs from verdict timing.

Use the selected jobs for Sentinel decisions even when optional jobs fail. Protect common test paths during repair, require a valid brief and report the actual merge window. Make attribution opt-in.

Audit existing tests for cost, duplication and false guarantees during CI setup. Require explicit approval and evidence that the remaining suite still catches the relevant failures before removing cases.
