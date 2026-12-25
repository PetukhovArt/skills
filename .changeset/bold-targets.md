---
"petukhovart-skills": minor
---

`setup-ci-health` sets targets near the limit of the project: it splits the critical path of a typical verdict into losses and work, computes how fast the pipeline could be, shows today, a safe and a bold number, asks for a measurement behind every "cannot be faster", and turns the reached time into the budget. It now goes over every tool, the package manager, the test runner and the bundler included. `stats.mjs` prints the whole critical path with its waits, and how long the trunk stays red.
