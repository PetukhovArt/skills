# Architecture checks by language

No single tool covers every language, so this is the one kind of check with a list of candidates. A tool the project already runs comes first, and every rule of [choosing a tool](checks.md#choosing-a-tool) still applies: look the candidate up now, plant one violation, see it red, remove it, see it green. A tool that stays green on the planted violation is out.

- [What the compiler already enforces](#what-the-compiler-already-enforces)
- [Candidates](#candidates)
- [Any language: a ban on imports](#any-language-a-ban-on-imports)
- [When stratum does not support the language](#when-stratum-does-not-support-the-language)

## What the compiler already enforces

The cheapest boundary is a build unit: a Rust crate, a Go `internal/` folder, a .NET project, a Gradle module, a Swift package target. The compiler refuses a dependency that is not declared, and no tool has to run. Propose it when a layer is already a folder that few others reach into. CMake targets declare links, but a relative `#include` still passes, so C and C++ need a check on top.

## Candidates

| Language | Tool | What to know |
|---|---|---|
| TypeScript, JavaScript, Vue | [stratum](https://github.com/PetukhovArt/stratum), by the author of this skill | layers, public entries, cycles, unused code; `--changed`, `diff --base` and a baseline |
| | [dependency-cruiser](https://github.com/sverweij/dependency-cruiser) | rules over paths, cycles; a file of known violations |
| | [eslint-plugin-boundaries](https://github.com/javierbrea/eslint-plugin-boundaries) | when the project stays on ESLint |
| Python | [import-linter](https://github.com/import-linter/import-linter) | contracts: layers, independence, forbidden imports; old ones go to `ignore_imports` |
| | [tach](https://github.com/tach-org/tach) | modules with declared dependencies and public interfaces |
| Go | [go-arch-lint](https://github.com/fe3dback/go-arch-lint) | components and what each may depend on |
| | [depguard](https://github.com/OpenPeeDeeP/depguard) | import bans, inside golangci-lint when the project already runs it |
| Rust | crates of a workspace | the compiler rejects a cycle between crates |
| | [cargo-modules](https://github.com/regexident/cargo-modules) | `dependencies --acyclic` finds cycles inside one crate |
| | [cargo-pup](https://github.com/DataDog/cargo-pup) | rules inside a crate; needs one fixed nightly toolchain |
| Java, Kotlin | [ArchUnit](https://github.com/TNG/ArchUnit) | rules are unit tests over bytecode; `FreezingArchRule` keeps old violations |
| | [Konsist](https://github.com/LemonAppDev/konsist) | the same idea over Kotlin source |
| C# | [ArchUnitNET](https://github.com/TNG/ArchUnitNET) | rules are unit tests over assemblies; can freeze old violations |
| | [NsDepCop](https://github.com/realvizu/NsDepCop) | namespace rules reported by the compiler; GPL-2.0, ask before adding |
| C, C++ | an import ban, below | no maintained tool with layer rules was found |
| PHP | [Deptrac](https://github.com/deptrac/deptrac) | layers; writes a baseline |
| Ruby | [Packwerk](https://github.com/Shopify/packwerk) | packages in Rails applications; old violations go to a todo file |
| Swift | [Harmonize](https://github.com/perrystreetsoftware/Harmonize) | rules are unit tests |
| Elixir | [Boundary](https://github.com/sasa1977/boundary) | a compiler step |

A tool whose rules are unit tests runs with the tests: its `when` globs cover every source file, not only the test folder.

## Any language: a ban on imports

[ast-grep](https://github.com/ast-grep/ast-grep) parses many languages with one binary, so one mechanism serves C++ and a repository of mixed languages. A rule names the import statement of the language, the files it may not appear in, and the text it may not contain:

```yaml
id: domain-does-not-reach-infra
language: Cpp
severity: error
message: domain must not include infra
files: ['src/domain/**']
rule:
  kind: preproc_include
  regex: 'infra/'
```

`sgconfig.yml` lists the folder with the rules (`ruleDirs: [rules]`), and `ast-grep scan` exits with 1 on a match of severity `error`. The `kind` is `using_directive` in C#, `import_spec` in Go, `use_declaration` in Rust, `import_declaration` in Java.

It judges each file alone, so it follows the diff with `{files}` and `perFile: true`. That is also its limit: it sees no cycles, no chain through a third file, and no use of a full name without an import. Say so in the plan.

## When stratum does not support the language

Take the candidate from the table now; the plan never waits for a tool to grow. Then offer once, in the last message of step 6, to ask for the language in stratum:

1. Look for it first: `gh issue list -R PetukhovArt/stratum --state all --search "<language>"`. When an issue exists, offer to add a comment there.
2. Otherwise draft one: the language and its build system, how an import finds its file, which rules the chosen tool cannot express. Nothing from the project itself: no name, path or code.
3. Show the draft and create the issue only after a yes to that text.

A user who wants to add the language themselves starts with the same issue: finding the file behind an import is the part to agree on before writing a parser.
