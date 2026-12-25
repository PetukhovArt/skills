# Checks: choosing them on the spot and following the diff

This file names no tools on purpose; only architecture has a [list of candidates](architecture.md), because no standard tool covers it. The languages, the build and the tools come from the project in front of you; the mechanisms below are the same everywhere.

- [Choosing a tool](#choosing-a-tool)
- [How a check follows the diff](#how-a-check-follows-the-diff)
- [What a full set covers](#what-a-full-set-covers)
- [Writing lanes.json](#writing-lanesjson)
- [What a dependency graph cannot see](#what-a-dependency-graph-cannot-see)

## Choosing a tool

For each kind of check the project needs, stop at the first that works:

1. **A rule or an option of a tool the project already runs.** Read its config and the `--help` of the installed version, not what you remember of it.
2. **The standard tool of the language or the build system**, the one that ships with the toolchain.
3. **An established tool of that ecosystem.** Look it up now, in the package registry and its current documentation. It qualifies when it runs without a person, returns a non-zero exit code on a finding, works on every OS the team uses, had a release within a year and has a license the project can accept.
4. **A small project script**, for rules about the project itself or about the diff.

Try the candidate on the whole repo before proposing it: the number of findings, the time, and three findings read in the code. Propose one tool per kind, with those numbers. One rule lives in one tool: when a new tool takes over a rule, turn it off in the old one in the same change.

A repository with several languages gets this choice once per language.

## How a check follows the diff

Ask the installed tool in this order and take the first yes:

1. **Does it accept a list of files and judge each one alone** (formatters, most linters)? `{files}` with `perFile: true`: deletions do not matter.
2. **Can it compare with a commit, or keep a baseline of old findings?** `{base}`, or the baseline file, which then belongs in `protected`.
3. **Does the build tool know what depends on what?** Its "affected" command. A deleted file runs the whole set.
4. **Does it keep a cache between runs** (compilers, type checkers, many test runners)? Always the whole command; the full lane writes the cache, the fast lane reads it.
5. **None of these.** One check per component, each with the `when` globs of its folder and of the folders it uses. When even that is over the budget: the full lane.

The last one needs nothing from the tool, so any project can follow the diff at least by component. A command that needs a map from files to components goes into a small project script.

**Old violations.** Without a baseline or a diff mode, a tool can still judge only added lines: a filter takes its output and the diff and keeps the findings on those lines. A pipe hides the exit code of the first command, so check that a crash of the tool still turns the lane red.

Two traps of "affected" commands: some return a special exit code when nothing is affected, which must count as green, and some treat everything or nothing as changed in a clone too shallow to hold the base.

## What a full set covers

A list to hold the project against, not a list to install.

| Kind | Catches | On a diff |
|---|---|---|
| Compile or type check | code that cannot work | whole, with a cache |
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
| `all` | the command for the whole repo; required when `run` uses a placeholder |
| `when` | globs that trigger it: `billing/**`, `!**/*.md`. Without it any change does; only exclusions mean everything else |
| `lanes` | `["full"]` for what a change need not wait for; both by default. `["fast"]` only with `report` or `diffOnly`: the full lane holds everything that blocks |
| `diffOnly` | it judges only what a change adds, so it has no `all`: needs `{base}` in `run` and `"lanes": ["fast"]`. Without a base it is red instead of green |
| `perFile` | deleted files are ignored; also right for a tool that looks for additions, such as new clones. Without it a deleted file runs `all` |
| `report` | never blocks |
| `metric` | feeds the health score ([health.md](health.md)) |
| `timeout` | seconds, 1800 by default |
| `lock` | checks with the same word here run one after another: two builds that share an output folder, two suites that share a port |

Top level: `trunk`, `fullLane` (the workflow file on GitHub, the pipeline name on GitLab), `budget` in seconds, `jobs` (checks at once, half the cores by default), `runAll` (globs that switch every check to the whole repo), `health` (`{ "min": 8 }` blocks below that score, `false` leaves the score out of the report), `credit` (the link under the report, `false` removes it), `sentinel`.

`runAll` holds lock files, tool and build configs, the pipeline files and `ci/**`.

A check that judges only new lines (comments, added suppressions) has no whole-repo form: give it `diffOnly`. Do not stand in `HEAD~1` for a missing base: in a push of two commits the first one is never seen.

Commands run through the system shell from the project root, so write them to work on every OS the team uses.

## What a dependency graph cannot see

Modules loaded by name at run time, files read at run time (tests that read documents or fixtures, so a document can break them), generated code, database migrations, environment files, assets, a test that starts a program. For each one, add a glob to `when` or `runAll`.

The full lane shows what was missed. An **escape** is a check red in the full lane that was green or skipped in the fast lane of the change that broke it. After each escape, either widen a trigger or write down that the full lane is enough for it. More than one escape a week means the triggers are too narrow.
