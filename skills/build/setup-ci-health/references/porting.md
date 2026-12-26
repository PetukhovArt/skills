# The lane runner in the project's own language

- [Which files need Node](#which-files-need-node)
- [Choosing the language](#choosing-the-language)
- [What the runner must do](#what-the-runner-must-do)
- [What it may leave out](#what-it-may-leave-out)
- [Proving it](#proving-it)

For a selected port, keep the shape of `lanes.json`. Update the runner commands and job images in the pipeline templates.

## Which files need Node

| File | Where it runs | Without Node on the project's runner |
|---|---|---|
| `lanes.mjs` | next to the project's toolchain, on every change | port it, by this page |
| `forge.mjs comment` | a job of its own, which needs nothing from the project | GitHub-hosted runners have `node`; on GitLab that job has its own `node` image. Or use a trusted native publisher for the same card |
| `forge.mjs green` | a step before the full lane | the same on GitHub-hosted runners; elsewhere remove the step, and the full lane does its work on every scheduled run |
| `sentinel.mjs` | a job of its own, but it repeats the checks, so it needs Node and the project's toolchain | set `sentinel.runner` to the ported command; copy `lanes.mjs` and `forge.mjs` next to it, since it imports them. Or integrate [existing automation](sentinel-setup.md) |
| `stats.mjs`, `conformance.mjs` | on the machine of whoever runs this skill | never copied into the project |

## Choosing the language

Take the first that is true:

1. The language of the project's existing CI and build scripts.
2. A scripting language that the CI image already has: Python, Ruby, PowerShell, PHP.
3. The project's own language, when it can run a source file without a separate build step (`go run`, `dotnet run`).
4. If none fits, return to the user with the cost of [adding Node](platforms.md#a-project-without-node) before changing the agreed runtime.

Use the standard library only, so the lane needs no install step.

## What the runner must do

Read the [reference runner](../scripts/lanes.mjs) and its [forge helpers](../scripts/forge.mjs) before writing the port. Match the runner's defaults, limits, glob syntax and order of decisions. Check these common sources of differences:

- **Options**: `--lane fast|full`, `--only a,b`, `--base <commit>`, `--jobs <n>`, `--config <file>`, `--reports <folder>`, `--list`.
- **Exit code**: 0 green, 1 a blocking check is red, 2 a broken config or option. Catch every error at the top and exit with 2: in many languages an uncaught one exits with 1, which reads as "a check is red".
- **Base commit**, first that applies: `--base`; the commit before the push, on a push to the trunk; the first parent, for a merge commit that the platform made for the change; the base named by the event; the merge base with the trunk. A named commit that is missing is fetched. No base, or one that cannot be found, means whole-repo mode for checks that support it.
- **Changed files**: `git diff --name-status --no-renames -z`, so a rename is a deletion and an addition and names arrive unquoted. Outside CI, files that are not committed count too.
- **Widening to the whole repo** follows the [configuration rules](checks.md#writing-lanesjson). Also widen on an empty diff in CI, a file name unsafe to pass via `{files}` or a command line too long for the system.
- **`diffOnly`**: gets the base in every case, and is red when there is none.
- **Missing is not empty**: without `when` any change triggers a check, with `[]` none does. A shortcut like `value or default` mixes the two up. The same goes for `lanes`.
- **Text**: read, write and print UTF-8 whatever the system's default is; file names and the report need it on Windows.
- **Config**: exit 2 before running checks for invalid keys, lanes, duplicate names, leftover placeholders or an empty selected lane. Apply the reference runner's `diffOnly` exception when validating `all` and full-lane coverage.
- **Running**: checks run at the same time up to `jobs`, checks with one `lock` one after another; a check over `timeout` is killed with its children and is red.
- **Output**: print one line per check and the full output of every red one. For blocking failures print `LANES_RED` followed by a JSON array of failed blocking check names. For a low score alone use `LANES_LOW_HEALTH`. The sentinel reads these markers.
- **Files**: write the lane duration in top-level `seconds` and `results: [{ name, state, blocking, why, seconds }]` to `reports/lanes.json`. Use `ok`, `red` or `skip` for state. Start `reports/lanes.md` with `<!-- setup-ci-health -->` and append the same report to `GITHUB_STEP_SUMMARY` when set.

## What it may leave out

Preserve [Health scoring and the request card](health.md) in the port or a separate trusted reporting step. If the port lacks `--skip-if-green`, remove that flag and account for running every scheduled check. If a selected feature is unsupported, resolve the trade-off before approval.

## Proving it

```
node <skill>/scripts/conformance.mjs --runner python --arg "ci/lanes.py"
```

Use one `--arg` per argument to preserve spaces. Pass an executable directly without shell pipes. Run from the project root on every supported OS, substituting the actual port command. The suite creates temporary repositories and compares checks, file arguments and exit codes. Then compare both runners' `--list` output on the last ten merged changes, supplementing missing history with representative scratch diffs.

Proceed only when all cases pass and both lists agree on each diff. Report any mismatch or unavailable test environment as a blocker. Repeat after changing the port.
