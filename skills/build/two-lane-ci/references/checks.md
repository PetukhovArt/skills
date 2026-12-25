# Checks: how each one follows the diff

Tools are examples per stack. Prefer the one the project has, and read its `--help` before writing a command: flags move between versions.

- [Three kinds of check](#three-kinds-of-check)
- [What a full set covers](#what-a-full-set-covers)
- [Commands by stack](#commands-by-stack)
- [Writing lanes.json](#writing-lanesjson)
- [What an import graph cannot see](#what-an-import-graph-cannot-see)

## Three kinds of check

| Kind | Examples | On a diff |
|---|---|---|
| **Per file** | formatter, syntactic lint, secret scan | changed files only, `perFile: true`; deletions do not matter |
| **By dependents** | tests, architecture rules | changed files plus whatever imports them; a deletion runs the whole set |
| **Whole program** | type check, compile, dead code | always whole; speed comes from an incremental cache, not from a file list |

## What a full set covers

A list to hold the project against, not a list to install. One kind can already be covered by a rule of a tool the project has: look there first.

| Kind | Catches | On a diff | Tools |
|---|---|---|---|
| Types, lint, format, tests | | | [by stack](#commands-by-stack) |
| Architecture | imports across layers, cycles, deep imports | changed files and their dependents | [by stack](#commands-by-stack) |
| Architecture drift | new edges between modules that no rule forbids | a metric: `stratum-lint diff --base {base}` | stratum |
| Duplication | copy-paste | new clones only: `jscpd src --baseline-from-ref {base} --fail-on-new-clones` | jscpd 5 (most languages), dupl (Go), PMD CPD |
| Dead code | unused files and exports | needs the whole graph; blocks on new ones through a baseline: `knip --check-suppressions` | knip, stratum `unused-exports` and `unreachable-modules` (JS, TS); vulture (Python); deadcode (Go) |
| Dependencies | unused, undeclared, known vulnerabilities | when a manifest or lock file changes; vulnerabilities on a schedule, since they appear without a change | knip, deptry, cargo-machete; npm audit, pip-audit, cargo-deny, govulncheck, OSV-Scanner |
| Secrets | keys and tokens | new commits | gitleaks, trufflehog |
| Suppressions | new `eslint-disable`, `@ts-ignore`, `# noqa`, `//nolint` | added lines | stratum `suppression`, a project script |
| Project rules | a raw call instead of the wrapper, a raw color instead of a token, a missing test id | added lines or changed files | ast-grep, Semgrep, a custom rule of the linter, a project script |
| Versions in step | the same version written in several manifests | when one of them changes | a project script |
| Titles and messages | the format of commits and of the request | the request itself | commitlint, a project script |
| Test quality | tests that depend on order, code no test reaches | full lane | random order (`vitest --sequence.shuffle`, pytest-randomly, `go test -shuffle=on`), coverage, Stryker, cargo-mutants |
| Bundle | size, modules that must not ship | full lane, or when the entry points change | size-limit, a project script |
| Protected configs | a change that switches a check off | when a check config changes | code owners |

**Old violations.** A tool without a baseline or a diff mode of its own still can judge only added lines: [reviewdog](https://github.com/reviewdog/reviewdog) reads the output of a linter or a type checker and keeps the findings on them (`-filter-mode=added -fail-level=any -diff="git diff {base}"`). A pipe hides the exit code of the first command, so check that a crash of the tool still turns the lane red.

## Commands by stack

`{files}` and `{base}` are filled by `lanes.mjs`.

| Stack | Per file | Types or compile | Architecture | Tests on a diff |
|---|---|---|---|---|
| TypeScript, JavaScript, Vue | `oxlint {files}`, `biome check {files}` | `tsc --noEmit --incremental`, `vue-tsc` | [`stratum-lint --changed={base}`](https://github.com/PetukhovArt/stratum), dependency-cruiser | `vitest related --run {files}`, `jest --findRelatedTests {files}` |
| Python | `ruff check {files}` | mypy or pyright with its cache | import-linter, tach | pytest-testmon with its data file cached |
| Go | `golangci-lint run --new-from-rev={base}` | `go vet ./...` | depguard, go-arch-lint | `go test ./...` with the build cache kept: unchanged packages come from the cache |
| Rust | `cargo fmt --check` | `cargo clippy` with `target/` or sccache kept | cargo-deny, crate boundaries | `cargo nextest run -E 'rdeps(=crate)'` for the changed crates |
| .NET | `dotnet format --verify-no-changes --include {files}` | `dotnet build` with the NuGet cache kept | ArchUnitNET, NetArchTest | `dotnet affected --from {base} --uncommitted none`, then `dotnet test affected.proj` |
| C, C++ | clang-format, `clang-tidy-diff.py` | the build through ccache or sccache | include rules in a project script | affected targets of Bazel, or CTest labels per component |
| JVM | ktlint, Checkstyle | Gradle with the build cache on | ArchUnit | `gradle check`: up-to-date tasks are skipped |
| Monorepo tools | | | Nx module boundaries | `nx affected -t test --base={base}`, `turbo run test --affected` |
| Any | gitleaks, ast-grep, Semgrep | | | |

- `dotnet affected` exits with 166 when nothing is affected: wrap it so that code means success.
- `turbo --affected` treats every package as changed in a clone too shallow to hold the base: fetch the history or set `TURBO_SCM_BASE`.
- Commands that need a map from files to crates, projects or components go into a small project script called by the check.

One rule lives in one tool. When a fast linter takes over a rule, turn it off in the slow one in the same change.

## Writing lanes.json

| Key of a check | Meaning |
|---|---|
| `name` | shown in the report; the sentinel uses it to repeat a red check |
| `run` | the command, with `{files}` (changed files) or `{base}` (base commit) when it can follow the diff |
| `all` | the command for the whole repo; required when `run` uses a placeholder |
| `when` | globs that trigger it: `src/**/*.ts`, `!**/*.md`. Without it any change does |
| `lanes` | `["fast"]`, `["full"]`; both by default |
| `perFile` | deleted files are ignored |
| `report` | never blocks |
| `metric` | feeds the health score ([health.md](health.md)) |
| `timeout` | seconds, 1800 by default |
| `lock` | checks with the same word here run one after another: two `cargo` commands share one build folder, two suites share one port |

Top level: `trunk`, `fullLane` (the workflow file on GitHub, the pipeline name on GitLab), `budget` in seconds, `jobs` (checks at once, half the cores by default), `runAll` (globs that switch every check to the whole repo), `health` (`{ "min": 8 }` blocks below that score, `false` leaves the score out of the report), `credit` (the link under the report, `false` removes it), `sentinel`.

`runAll` holds lock files, tool configs, the pipeline files and `ci/**`.

A check that judges only new lines (comments, added suppressions) has no whole-repo form. Give `all` the same command against the previous commit, `HEAD~1` (not `HEAD^`: the Windows shell drops the `^`), and keep the check in the fast lane.

Commands run through the system shell from the project root, so write them to work on every OS the team uses.

## What an import graph cannot see

Dynamic imports, files read at run time (tests that read the README or fixtures, so a document can break them), generated code, database migrations, environment files, assets, a test that starts a CLI. For each one, add a glob to `when` or `runAll`.

The full lane shows what was missed. An **escape** is a check red in the full lane that was green or skipped in the fast lane of the change that broke it. After each escape, either widen a trigger or write down that the full lane is enough for it. More than one escape a week means the triggers are too narrow.
