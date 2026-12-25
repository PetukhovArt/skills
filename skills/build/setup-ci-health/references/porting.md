# The lane runner in the project's own language

- [Which files need Node](#which-files-need-node)
- [Choosing the language](#choosing-the-language)
- [What the runner must do](#what-the-runner-must-do)
- [What it may leave out](#what-it-may-leave-out)
- [Proving it](#proving-it)

The scripts of this skill are Node files. A project whose CI has no Node does not have to take it: rewrite `lanes.mjs` in a language the team already runs there. `lanes.json` keeps its shape. In the pipeline templates change the lines that call `node ci/lanes.mjs` and, on GitLab, the image of the lane jobs.

## Which files need Node

| File | Where it runs | Without Node on the project's runner |
|---|---|---|
| `lanes.mjs` | next to the project's toolchain, on every change | port it, by this page |
| `forge.mjs comment` | a job of its own, which needs nothing from the project | GitHub-hosted runners have `node`; on GitLab that job has its own `node` image. Or leave the comment out: the report is in the job summary and the artifacts |
| `forge.mjs green` | a step before the full lane | the same on GitHub-hosted runners; elsewhere remove the step, and the full lane does its work on every scheduled run |
| `sentinel.mjs` | a job of its own, but it repeats the checks, so it needs Node and the project's toolchain | set `sentinel.runner` to the ported command; copy `lanes.mjs` and `forge.mjs` next to it, since it imports them. Or use the platform's failure notification |
| `stats.mjs`, `conformance.mjs` | on the machine of whoever runs this skill | never copied into the project |

## Choosing the language

Take the first that is true:

1. The language of the project's existing CI and build scripts.
2. A scripting language that the CI image already has: Python, Ruby, PowerShell, PHP.
3. The project's own language, when it can run a source file without a separate build step (`go run`, `dotnet run`).
4. None of these: add the `node` program ([platforms.md](platforms.md#a-project-without-node)). A port that has to be compiled before every lane costs more than it saves.

Use the standard library only, so the lane needs no install step.

## What the runner must do

`lanes.mjs` is the reference, with `remoteOf` and `MARKER` from `forge.mjs`: read it whole before writing, and keep its order of decisions. Key names, defaults, glob syntax, limits and environment variables are in the code only, so that they cannot differ from this page. The parts that go wrong most often:

- **Options**: `--lane fast|full`, `--only a,b`, `--base <commit>`, `--jobs <n>`, `--config <file>`, `--reports <folder>`, `--list`.
- **Exit code**: 0 green, 1 a blocking check is red, 2 a broken config or option. Catch every error at the top and exit with 2: in many languages an uncaught one exits with 1, which reads as "a check is red".
- **Base commit**, first that applies: `--base`; the commit before the push, on a push to the trunk; the first parent, for a merge commit that the platform made for the change; the base named by the event; the merge base with the trunk. A named commit that is missing is fetched. No base, or one that cannot be found, means every check runs on the whole repo.
- **Changed files**: `git diff --name-status --no-renames -z`, so a rename is a deletion and an addition and names arrive unquoted. Outside CI, files that are not committed count too.
- **Widening to the whole repo**: no base, an empty diff in CI, a `runAll` file, a deleted file (unless `perFile`), a file name that is unsafe in a shell, a command line too long for the system.
- **`diffOnly`**: gets the base in every case, and is red when there is none.
- **Missing is not empty**: without `when` any change triggers a check, with `[]` none does. A shortcut like `value or default` mixes the two up. The same goes for `lanes`.
- **Text**: read, write and print UTF-8 whatever the system's default is; file names and the report need it on Windows.
- **Config**: unknown keys, an unknown lane, a name used twice, a leftover `<<placeholder>>`, a missing `all`, a blocking check that the full lane never runs, a lane without checks: exit 2 before anything starts.
- **Running**: checks run at the same time up to `jobs`, checks with one `lock` one after another; a check over `timeout` is killed with its children and is red.
- **Output**: one line per check, the whole output of every red one, and the line `LANES_RED ["name"]` in valid JSON when the lane is red. The sentinel reads that line from the log.
- **Files**: `reports/lanes.json` with `results: [{ name, state, blocking, why, seconds }]`, `state` being `ok`, `red` or `skip`; `reports/lanes.md`, a table for people whose first line is `<!-- setup-ci-health -->`; the rest of its look is free. On GitHub the same text is appended to the file named in `GITHUB_STEP_SUMMARY`.

## What it may leave out

`metric` and the health score. Then `lanes.json` says `"health": false` and has no `metric`, and the runner exits with 2 on a config that has either, so that nobody believes it is counted. Also `--skip-if-green`, which needs the platform's API. Drop that option from the pipeline line then.

## Proving it

```
node <skill>/scripts/conformance.mjs --runner "python ci/lanes.py"
```

It builds small repositories in the temp folder, runs the command in them and compares what ran, with which files, and the exit code. A failed case prints what the runner said. Run it on every OS the runner serves. Then run both runners with `--list` on the last ten merged changes of the project and compare the lists.

Done when every case passes. A case that cannot pass is a difference to tell the user about, not to work around. After a later change to the port, run it again.
