# petukhovart-skills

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
