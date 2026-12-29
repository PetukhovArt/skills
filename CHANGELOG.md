# petukhovart-skills

## 0.5.1

### Patch Changes

- [`e3a11de`](https://github.com/PetukhovArt/skills/commit/e3a11deb1984ed2e761db83b37bd153a49f80fc2) Thanks [@PetukhovArt](https://github.com/PetukhovArt)! - Show the source revision on Health cards so readers can identify an earlier result when a newer pipeline is canceled before publication.

- [`6d5598d`](https://github.com/PetukhovArt/skills/commit/6d5598d037667d4eb6b6565540f519ade5fd0990) Thanks [@PetukhovArt](https://github.com/PetukhovArt)! - Respect the requested CI delivery workflow. Keep separate verification and rollback steps within one pull or merge request when requested.

- [`13434d5`](https://github.com/PetukhovArt/skills/commit/13434d55e5575a807353c99543749b82464654bb) Thanks [@PetukhovArt](https://github.com/PetukhovArt)! - Count temporary CI verification drafts toward the user's pull or merge request limit. Ask before pushing branches for extra requests.

- [`13d4ec6`](https://github.com/PetukhovArt/skills/commit/13d4ec637b29989de29c9178735b2e7ab580eca7) Thanks [@PetukhovArt](https://github.com/PetukhovArt)! - Report CI progress against the agreed timing window, including queue time where applicable. Keep individual run times and Health publication separate from the overall speed result.

## 0.5.0

### Minor Changes

- [`1a07073`](https://github.com/PetukhovArt/skills/commit/1a0707336cf90e67ca4e454cdbd6ba056558d540) Thanks [@PetukhovArt](https://github.com/PetukhovArt)! - Make CI interview questions self-contained and rank options against the chosen timing target and coverage. Keep one decision record across experiments and resumed interviews, preserving unanswered questions and separate approvals for trials and implementation.

  Check delivery paths, idle time, dependency caches, artifact transfers and transitive consumers. Verify test splits before recommending them. Label timing scopes, separate required-job verdicts from overall branch runs and omit misleading comparisons.

  Verify tool migrations beyond imported settings. Separate formatting from correctness checks, keep uncovered rules at their existing trigger and show any extra review work before dropping automated coverage.

  Confirm the Sentinel account and escalation route before activation. Keep incidents open for diagnosis when a local retry passes or reproduces a different set of failed checks.

  Show the lane verdict separately from the Health score and label the score as advisory or subject to a minimum. Distinguish metric selection from approval to block changes.

  Prepare the implementation plan and assess combined check timings before requesting rollout approval. Keep probe permissions separate.

  Show compact expandable check summaries with individual ratings and weighted deductions. Preserve warnings when a gate fails and keep layout decisions separate from enforcement and implementation approval.

  Ground Health proposals in project standards, review threads and incident history. Validate historical scans against known failures, clean controls and broken configurations. Separate estimates, replay results, verified merge prevention and protection against recurrence.

  Evaluate false blocks per rule and avoid inferring test coverage from commit labels or changed files. Preview Health rows and their effects before approval. Name grouped checks by behavior and distinguish unscored trials from penalties and gates. Keep separate interview decisions open until each is resolved.

  Probe recurring duplication across changed and unchanged files. Check Health results for repeatability under controlled inputs. Account for floating dependencies and map applicable project standards to current and planned checks before requesting approval.

  Calibrate Health penalties against actionable findings. Review evidence for scope exclusions before changing what counts toward the score.

  Distinguish confirmed CI time limits from incomplete measurements and compare full and affected tests on matched changes. Verify test identities and rerun incomplete trials with the proposed worker count and checks.

- [#6](https://github.com/PetukhovArt/skills/pull/6) [`c57ac9a`](https://github.com/PetukhovArt/skills/commit/c57ac9a559daa24f68f87b9355628b4cafcf2585) Thanks [@PetukhovArt](https://github.com/PetukhovArt)! - Walk through CI choices one question at a time in setup-ci-health. Show the trade-offs and recommendation for each decision, then use the answer to select the next question. Carry the agreed scope through rollout and verify each check in its assigned lanes. Report gaps when CI history is unavailable.

  Set up a project-specific Health card on every change, prevent new debt and automate repeated review checks. Configure Sentinel independently of lane changes, verify required jobs and hand off missing permissions without waiting for future traffic.

  Keep verdicts consistent across CI and Health, isolate incidents by trigger and workflow, verify the publisher identity and exclude optional jobs from verdict timing.

  Use the selected jobs for Sentinel decisions even when optional jobs fail. Protect common test paths during repair, require a valid brief and report the actual merge window. Make attribution opt-in.

  Audit existing tests for cost, duplication and false guarantees during CI setup. Require explicit approval and evidence that the remaining suite still catches the relevant failures before removing cases.

## 0.4.0

### Minor Changes

- [`70c4f4f`](https://github.com/PetukhovArt/skills/commit/70c4f4fd95a5a469423230aa23311fb4ee498aeb) Thanks [@PetukhovArt](https://github.com/PetukhovArt)! - `setup-ci-health` sets targets near the limit of the project: it splits the critical path of a typical verdict into losses and work, computes how fast the pipeline could be, shows today, a safe and a bold number, asks for a measurement behind every "cannot be faster", and turns the reached time into the budget. It now goes over every tool, the package manager, the test runner and the bundler included. `stats.mjs` prints the whole critical path with its waits, and how long the trunk stays red.

- [`6d79104`](https://github.com/PetukhovArt/skills/commit/6d791044eb2d6ead278bed8223e6a18ace573bd3) Thanks [@PetukhovArt](https://github.com/PetukhovArt)! - `setup-ci-health` looks for slow linters, formatters and type checkers while it maps the checks, measures a faster replacement on the project itself and asks whether to replace the old tool, before the plan and not at the end of the work.

## 0.3.0

### Minor Changes

- [`1625628`](https://github.com/PetukhovArt/skills/commit/16256288c37224ad3979b08d69cda503021179dc) Thanks [@PetukhovArt](https://github.com/PetukhovArt)! - New skill `setup-ci-health`: checks what it can reach (forge, sign-in, runs, logs, rights), measures a project's CI, asks what the measurements cannot settle, and rebuilds it as a fast diff-scoped lane on every change plus a scheduled full lane, with a health score and a sentinel that reproduces a red trunk and prepares a verified fix. Works with GitHub and GitLab, any stack, with a contract and a conformance suite for porting the lane runner to a project's own language, and with a list of architecture checkers by language. The repo is now also a native Antigravity plugin, next to Claude Code and Codex.

## 0.2.0

### Minor Changes

- [`e7376fc`](https://github.com/PetukhovArt/skills/commit/e7376fc1eda8a6be12b14683f4a0aafe7eaee552) Thanks [@PetukhovArt](https://github.com/PetukhovArt)! - Added the user-invoked `reframe` skill: names the task in the terms experts and neighboring fields use, with confirmed sources, then rewrites it with them.

## 0.1.0

### Minor Changes

- [`030e14d`](https://github.com/PetukhovArt/skills/commit/030e14d3231c39918e45412198d6820d69140ac2) Thanks [@PetukhovArt](https://github.com/PetukhovArt)! - Add `raise-the-bar` (productivity, user-invoked): before any work starts, rewrites a task to the bar a top professional would set, as an outcome, a hard target, raw material, methods with the field's instruments and an outside judge.
