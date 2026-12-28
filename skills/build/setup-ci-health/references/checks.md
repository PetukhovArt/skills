# Checks: choosing them on the spot and following the diff

- [Choosing a tool](#choosing-a-tool)
- [Replacing a slow tool](#replacing-a-slow-tool)
- [How a check follows the diff](#how-a-check-follows-the-diff)
- [Project evidence](#project-evidence) and [verifying prevention](#verify-prevention)
- [Review work](#review-work) and [no new debt](#no-new-debt)
- [What a full set covers](#what-a-full-set-covers)
- [Writing lanes.json](#writing-lanesjson)
- [What a dependency graph cannot see](#what-a-dependency-graph-cannot-see)

## Choosing a tool

For each kind of check the project needs, stop at the first that works:

1. **A rule or an option of a tool the project already runs.** Read its config and the `--help` of the installed version, not what you remember of it.
2. **The standard tool of the language or the build system**, the one that ships with the toolchain.
3. **An established tool of that ecosystem.** Look it up now, in the package registry and its current documentation. It qualifies when it runs without a person, returns a non-zero exit code on a finding, works on every OS the team uses, had a release within a year and has a license the project can accept.
4. **A small project script**, for rules about the project itself or about the diff.

Try the candidate on the whole repo before proposing it. Record elapsed time, the finding count and up to three findings verified in code. Plant a violation in a disposable checkout, see the check fail and restore the clean result. Propose one tool per kind with that evidence. Assign each rule to one tool.

A repository with several languages gets this choice once per language.

## Replacing a slow tool

Use these candidates as starting points. Check current availability and compatibility before measuring them:

| In place of | Look at |
|---|---|
| ESLint, Prettier | oxlint with oxfmt, or Biome |
| `tsc` before TypeScript 7 | TypeScript 7, the native compiler |
| ESLint import and boundary plugins | [stratum](https://github.com/PetukhovArt/stratum), by the author of this skill, or another architecture checker |
| flake8, pylint, isort, black | ruff |
| mypy, pyright | ty, pyrefly |
| PHP_CodeSniffer, PHP CS Fixer | mago |
| several Go linters run one by one | golangci-lint |
| npm, Yarn 1 | pnpm, bun |
| pip, Poetry, pipenv | uv |
| Jest | Vitest, or the test runner built into the runtime |
| `cargo test` | cargo-nextest, with doc tests in a run of their own |
| pytest, PHPUnit or RSpec in one process | pytest-xdist, ParaTest, parallel_tests |
| webpack, Babel | Rspack, Vite, SWC |
| compiling C, C++ or Rust from zero in each run | ccache or sccache, and a faster linker |
| `docker build` without a cache from the last run | BuildKit with an external cache |

For another language search its registry for the kind of tool plus "fast" or "native". Before any replacement try what the installed tool can already do: its cache, its workers, a newer version. Often that is the larger win, and nothing is lost.

For a tool with rules follow the six steps. For the others the first two become one question, "what does it do here that the new one does not": plugins, lifecycle scripts, private registries and the lock file of a package manager; mocks, snapshots, environments, reporters and isolation of a test runner; loaders and output of a bundler. Verify [test identities](#how-a-check-follows-the-diff) for a new runner and resolved versions for a new installer.

1. **Inventory active rules.** Resolve the configuration for each relevant file type and override. Classify rules by the failure they prevent. A preference about formatting applies only to style. The same plugin may also catch unintended writes or broken state handling. Map each rule to a candidate. Verify even the settings imported by a migration command.
2. **Account for each gap.** Check actual findings and whether another tool catches the same failure. Track verified replacements, partial matches, missing coverage and untested proposals separately. A planned custom check, a possible type error or an untested formatter remains open. Name each unresolved rule group in the summary.
3. **Measure both on the same files.** Compare the paths actually checked, exclusions and enabled rules. Exclude empty or aborted scans. A completed scan can exit nonzero for findings. Distinguish files from the parts checked inside them, such as a script and a template in one component. Label unmatched timings as separate observations. Compare the complete replacement, including any retained checks, at the same enforcement point before claiming savings.
4. **Compare the findings.** Match findings by location, rule intent and severity. Explain mismatches, including path resolution and exclusions. Plant failures for each distinct rule family and a valid control. Test whether a suppression can bypass a required rule. Limit conclusions to the behaviors tested. Credit another check only if the actual command, configuration and file selection catch the fault on the relevant changes.
5. **Recommend an outcome.** Before retiring a tool, verify required rule coverage, baseline behavior, distribution through the approved registry and execution on a representative runner. With gaps propose a shadow trial and keep the original gate. Replace fully when all required behavior survives or the user explicitly retires each lost rule. Split coverage when the old tool still enforces a few unique rules. Keep the old tool alone when its unique behavior is essential and splitting brings no benefit.
6. **After plan approval, apply that outcome.** For full replacement, remove obsolete packages, plugins, configs, scripts, hook entries, editor settings, CI steps and suppressions. For split coverage keep unique rules at their existing trigger and scope unless the user approves a move. Verify both sets with planted violations. For retention, leave the original setup in place.

Show the user one line per tool with the old and new times, scope, verified coverage, remaining gaps and effect on verdict time. A faster pre-commit hook alone saves no CI time.

Before recommending removal of the last automated check for a behavior, measure the cost of keeping just that check where possible. Few rules or zero current findings say little about that cost. Moving detection to review loses automated coverage and adds work. Name the failure reviewers would have to catch. Keep the check pending a verified replacement or explicit acceptance of that loss.

## How a check follows the diff

Choose the narrowest scope that preserves the behavior. A file list is safe for independent checks. For type, dependency and integration checks verify the dependency closure before accepting a shortcut.

1. **Does it accept a list of files and judge each one alone** (formatters, most linters)? `{files}` with `perFile: true`: deletions do not matter.
2. **Can it compare with a commit, or keep a baseline of old findings?** `{base}`, or the baseline file, which then belongs in `protected`.
3. **Does the build tool know what depends on what?** Its "affected" command. A deleted file runs the whole set.
4. **Can it reuse incremental state?** Compare a cached full command with a dependency-aware scope. Keep a full fallback when selection cannot be trusted.
5. **None of these.** One check per component, each with the `when` globs of its folder and of the folders it uses. When even that is over the budget: the full lane.

For a new test selector or runner, compare the reference and candidate on the same revision, diff base and settings. Compare repository-relative paths and fully qualified case names, including parameter variants and duplicate occurrences. Equal counts can hide a missing test and an unrelated addition. Map intentional moves after a split. Report missing, extra and newly skipped cases for each change. If only file lists are available, limit the claim to file selection.

Verify actual execution with a fault that an unchanged dependent test must catch, then restore the control. Keep the broader selection on unexplained omissions. After correcting the selector, repeat the comparison and timing for every affected sample.

For type checking, include transitive consumers through re-exports, aliases and generated declarations. Use the project's resolver or build graph. A direct-import scan is only a timing probe. Widen on uncertain edges, removed files, shared declarations and configuration changes.

Prove the scope on a scratch chain: a module exports a number, an intermediate file re-exports it and an unchanged consumer requires a number. Change only the original value to a string without renaming it. Both the reference and candidate must report the consumer error and pass after restoration. Check process status and diagnostics. Missing output or a timeout is inconclusive. When comparing against old debt, time both revisions and include selection overhead.

Component selection needs no special tool support. A command that needs a map from files to components goes into a small project script.

**Old violations.** Apply the no-new-debt rule below to each check with legacy findings.

Two traps of "affected" commands: some return a special exit code when nothing is affected, which must count as green, and some treat everything or nothing as changed in a clone too shallow to hold the base.

## Project evidence

Before proposing checks or metrics, record the scope, links, findings and missing access for each source:

- Applicable project instructions, standards, decision records and existing automated policies. Identify the paths and exceptions each rule covers.
- [Review discussions](#review-work), including resolved threads. Separate repeated requests from individual high-impact defects.
- Issues, incident reports, reverts, hotfixes, regression tests and fixes in version history. Link related records to one incident. Verify the failure against the change or report before counting it. A commit title alone is a lead.

Reconcile each applicable written rule with its current enforcement point and planned outcome. Include rules that stay in review, lack a reliable check or would lose coverage when a tool is removed. Link overlapping sources to one rule. Summarize counts in the interview and keep the complete mapping in the plan. Examples alone cannot establish full coverage. Record omissions and reasons without automatically adding every standard to Health.

Use the requested history window. For a full audit follow pagination and include older incidents beyond the review sample. Otherwise state the window, selection method and limits. Keep unavailable history distinct from a search with no findings.

For each recurring or severe failure identify the invariant that broke. Prefer an existing type constraint, lint rule or build check, then a focused regression test or project-native rule. Avoid matching a historical file name or one literal example. Keep contextual decisions with reviewers. Prioritize unique incidents covered, severity, review time saved and cost on the critical path.

### Verify prevention

Use incident classifications to select experiments. They establish neither a coverage ceiling nor an achieved rate. While replays are running, give counts for completed, pending and inconclusive cases. Keep estimates separate. When history permits, reserve recent incidents before designing rules and report their results separately to check whether the rules generalize.

Before a batch, run a known defect, its correction and a broken configuration through the same command and result parser. Expect the named finding, a clean control and an inconclusive run respectively. Repeat across tool or configuration changes in the history. Check exit status, both output streams and the files actually analyzed. A missing diagnostic counts as a miss only after a complete scan of the intended scope. If a control fails, invalidate affected results, fix the replay setup and rerun those cases before reporting totals.

For each candidate, replay the offending change and corrected control safely in isolation or reproduce the same fault in a minimal fixture. Verify the actual trigger would select the check before merge and it fails for the right reason. Include a valid variation to catch overfitting. Record fixture evidence separately from historical replay. Do not execute untrusted historical code with credentials or publishing enabled.

Inspect the diagnostic. A failure that disappears after a fix counts only if it identifies the defect. Exclude unrelated findings and setup failures from catches. If only the revision before the fix is available, mark detection at introduction unverified. A regression test written with the fix can demonstrate recurrence protection. A test file in the patch proves neither behavior nor prevention.

Check whether an existing test already caught the bug. Trace its result on the relevant revision through the job, pipeline and effective branch policy. Separate missing coverage, a skipped check, a late verdict and a failure that allowed merge. Prefer fixing selection or enforcement over duplicating a test.

Report distinct incidents a [verified merge gate](rollout.md#verify-merge-enforcement) would prevent divided by all confirmed incidents in scope. Count overlapping checks once per incident. Keep untested and manual cases in the denominator. Report proposed, advisory and post-merge detections separately. With no incidents report unavailable. With partial history limit claims to the observed sample.

Example: of ten confirmed incidents, types catch five and lint catches four, including two also caught by types. If only types block merge, detection is seven of ten and prevention is five of ten. Requiring both could prevent seven, pending verification.

Before promoting a rule to blocking, replay it on representative changes outside its design set. Report how many requests it flagged out of all scanned and how many flagged requests were justified, false or unresolved per rule. A rule can fire rarely and still be wrong half the time. Keep a candidate with false blocks advisory and retest after correction.

If the user sets a prevention target, test the next uncovered failure family and recompute after each approved change. Stop at the target or show remaining misses and the measured constraint or permission needed. Never improve the percentage by shrinking the sample.

## Review work

By default sample review threads on up to 30 recent merged changes. Expand for a wider requested scope. Group themes repeated on at least three distinct changes, counting each theme once per change. For each theme give examples, affected changes, and coverage:

- Deterministic: map to an existing executable rule or propose one in CI.
- Contextual: show the decision a reviewer still owns. Propose a focused AI review prompt or project agent instruction with an example. Edit only with agreement.

Report automated themes / all recurring themes before and after the setup. Count only proven rules that cover the theme. Give the number of changes sampled and any access gaps. With no denominator report unavailable.

When reviewers repeatedly flag duplication, try a clone detector on their examples before deciding whether to include it. Copy a block from an unchanged file into a new one in a scratch change. Compare against the relevant codebase, then filter new findings to changed code. Scanning changed files alone can miss the original. Verify the copy is detected, reuse of the original clears it and old clones cost nothing. Report runtime, noisy matches and missed cases such as similar behavior written differently.

Where no tool enforces a selected invariant, implement the smallest project-native check after approval. Start with a violating fixture and a valid control. Prove the named failure, correct it, then wire the command into the applicable jobs and [Health card](health.md). Include location and remediation in failures. Verify a tool crash also fails the job.

### No new debt

For each blocking rule compare the head against its trusted base using the same tool, config and scope. Use a multiset of stable fingerprints (rule, path, symbol or normalized finding, with occurrence counts). Fail on any positive difference. Replacing one old finding with a different one fails even at equal totals.

Prefer computing the base on each change so fixes automatically shrink the allowance after merge. For a stored baseline, use a trusted owner-approved update that only removes resolved findings after complete scans. Protect the file and update logic. On missing base, partial output or tool failure preserve the baseline and block comparison. Prove unchanged debt passes, a swap fails and removed debt cannot return. For a clean rule, keep the full gate.

## What a full set covers

A list to hold the project against, not a list to install.

| Kind | Catches | On a diff |
|---|---|---|
| Compile or type check | code that cannot work | verified transitive scope or cached full check |
| Lint and format | traps of the language, style noise in review | changed files |
| Tests | changed behavior | tests that depend on the change |
| Architecture | dependencies across layers, cycles, reaching past a public entry | changed files and what depends on them |
| Architecture drift | new dependencies between modules that no rule forbids | a metric: the number of new edges |
| Duplication | copy-paste | clones that the base does not have |
| Dead code | files and symbols nobody uses | needs the whole graph; blocks on new ones through a baseline |
| Dependencies | unused, undeclared, known vulnerabilities | when a manifest or lock file changes; vulnerabilities on a schedule too, since they appear without a change |
| Secrets | keys and tokens | new commits |
| Suppressions | new comments that switch a check off | added lines |
| Project rules | a raw call instead of the project's wrapper, a missing required attribute | added lines or changed files |
| Versions in step | one version written in several files | when one of them changes |
| Titles and messages | the format of commits and of the request | the request itself |
| Test quality | tests that depend on order, code no test reaches, tests that assert nothing | full lane: random order, coverage, mutation |
| Artifact | size, parts that must not ship | full lane, or when what is packaged changes |
| Protected configs | a change that switches a check off | when a check config changes; code owners |

## Writing lanes.json

[lanes.example.json](../assets/lanes.example.json) shows the shape. Replace every `<<...>>` with what you chose above: `lanes.mjs` refuses a config that still has one.

| Key of a check | Meaning |
|---|---|
| `name` | shown in the report; the sentinel uses it to repeat a red check |
| `run` | the command, with `{files}` (changed files) or `{base}` (base commit) when it can follow the diff |
| `all` | whole-repo command, required when `run` uses a placeholder unless the check is `diffOnly` |
| `when` | globs that trigger it: `billing/**`, `!**/*.md`. Without it any change does; only exclusions mean everything else |
| `lanes` | both by default. Use `["full"]` for checks outside the change verdict. Only `report` or `diffOnly` checks may use `["fast"]` alone |
| `diffOnly` | it judges only what a change adds, so it has no `all`: needs `{base}` in `run` and `"lanes": ["fast"]`. Without a base it is red instead of green |
| `perFile` | ignore deletions for this check. Otherwise a matching deletion widens it to the whole repo, subject to `diffOnly` |
| `report` | a failed command does not block directly. A missing diff base always blocks a diff-only check. Its metric can lower Health below a configured minimum |
| `metric` | feeds the health score ([health.md](health.md)) |
| `timeout` | seconds, 1800 by default |
| `lock` | checks with the same word here run one after another: two builds that share an output folder, two suites that share a port |

Top level: `trunk`, `fullLane` (the workflow file on GitHub, the pipeline name on GitLab), `budget` in seconds ([where it comes from](targets.md#5-hold-what-was-reached)), `jobs` (concurrent checks), `runAll`, `health`, `credit` (opt in with `true` to link the skill repository), `sentinel`.

Include lock files, tool and build configs, pipeline files and the selected runner folder in `runAll`. A matching change or deletion widens every check in the selected lane, even a `perFile` check. A `diffOnly` check still uses the real base. Substituting `HEAD~1` would miss earlier commits of a push.

Commands run through the system shell from the project root, so write them to work on every OS the team uses.

## What a dependency graph cannot see

Modules loaded by name at run time, files read at run time (tests that read documents or fixtures, so a document can break them), generated code, database migrations, environment files, assets, a test that starts a program. For each one, add a glob to `when` or `runAll`.

The full lane shows what was missed. An **escape** is a check red in the full lane that was green or skipped in the fast lane of the change that broke it. During setup widen the trigger or record the agreed full-only coverage.
