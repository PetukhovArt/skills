# Platforms: pipeline files and their traps

- [A project without Node](#a-project-without-node)
- [A release waits for the checks](#a-release-waits-for-the-checks)
- [GitHub](#github)
- [GitLab](#gitlab)
- [Other forges](#other-forges)

The pipeline file stays thin: checkout, toolchain, one `lanes.mjs` line. What runs is decided in `lanes.json`, so it is the same locally and testable without a push. Replace the `SETUP` step of each template with the project's toolchain and dependency cache.

**Several operating systems.** The fast lane runs on the one most of the team ships on, usually Linux; the full lane is a matrix of the same `lanes.mjs` line over all of them, with the OS in the name of the uploaded report. A check that breaks on one OS often (paths, shells, native modules) stays in the fast lane as a second small job.

**Direct pushes to the trunk.** A lane that runs on requests never sees them. Either protect the trunk with the required check, or add a push to the trunk as a trigger of the fast lane: `lanes.mjs` then compares with the trunk before the push, so every commit of the push is covered.

**Few merges a day.** Run the full lane on each push to the trunk instead of on a schedule: the templates have the lines, commented out.

**The runner's shell.** The templates are written for a POSIX shell. On a Windows runner GitHub needs `shell: bash` for the one step that has an `if` (the template sets it); GitLab runs PowerShell, and the template's lines are plain commands that work there.

**A commit that is already green.** The scheduled full lane skips it when a run on that commit did its checks, was green and is under 20 hours old. A run that skipped leaves no report in its artifacts, and that is how the two are told apart: keep the artifact upload. So a nightly run always does the work, and checks whose answer changes without a commit (vulnerabilities) are at most a day late.

**A step that is an action or a service** (a composite action, a container, a benchmark that posts a comment) cannot be a `lanes.mjs` command. It stays a separate job, triggered by its own files, and is listed next to the lane in the plan.

## A project without Node

Two ways, and the user picks: the lane runner [in the project's own language](porting.md), or the ready scripts plus the `node` program. The scripts are plain files without packages, so the second way brings no `package.json` and no install step, only the program, 20 or newer:

- GitHub: hosted runners already have it. On your own runners or in a job `container`, add `actions/setup-node` to the `SETUP` step.
- GitLab and other container runners: use the project's own image and add the program to it: `COPY --from=node:24-slim /usr/local/bin/node /usr/local/bin/node` in an image based on Debian or Ubuntu, the system package in others.
- Hooks on people's machines: when the team has no Node, keep the hooks on the project's own tools and leave the lanes to CI.

## A release waits for the checks

A publishing job that starts from the same push as the checks does not wait for them. Make it depend on them.

GitHub: `full-lane.yml` has the `workflow_call` trigger, so the release workflow runs it as its first job. The publishing job stays where it is, which matters to registries that trust a workflow by its file name.

```yaml
jobs:
  checks:
    uses: ./.github/workflows/full-lane.yml
    permissions: { contents: read, actions: read }
  publish:
    needs: checks
```

Without lanes the same works with the project's own CI workflow: add `workflow_call:` to its `on:`. If its `concurrency` group is a fixed name, put `${{ github.workflow }}` into it, or the called run and the ordinary one cancel each other.

GitLab: put both jobs in one pipeline and give the publishing job `needs: [full-lane]`, with a rule that starts the full lane in the pipelines that publish (a tag, or a push to the trunk).

The full lane holds every blocking check, `lanes.mjs` refuses a config where one is missing. The exception is a `diffOnly` check, which has no meaning without a change: the fast lane saw it before the merge.

See it red once: a failing check on a scratch branch with the publishing step replaced by `echo`.

## GitHub

Templates: [fast-lane.yml](../assets/github/fast-lane.yml), [full-lane.yml](../assets/github/full-lane.yml), [sentinel.yml](../assets/github/sentinel.yml).

- **Select inside the lane, not with `paths`.** A required workflow skipped by a path filter stays pending and blocks the merge. A lane that finds nothing to do reports green.
- **`fetch-depth: 2`.** A pull request run checks out the merge commit; its first parent is the trunk, and the difference is exactly the change. A push of several commits or a merge queue needs an older base, which the script fetches in a public repository; in a private one set `fetch-depth: 0` for those triggers.
- **`merge_group`** must be a trigger of every required workflow before a merge queue is turned on, or the queue waits for a check that never reports.
- **`schedule`** runs on the default branch only, can be late, most of all at the start of an hour, and is turned off in a public repository after 60 days without activity. For a release branch, a scheduled job calls `gh workflow run full-lane.yml --ref <branch>`.
- **`GITHUB_TOKEN` and new pull requests.** Checks on a pull request opened with it wait for someone to press "Approve workflows to run". For fixes that verify themselves, give the sentinel a GitHub App token or a fine-grained personal token: Actions read, Issues write, Contents and Pull requests write (read is enough in `notify`).
- **The comment is a job of its own.** The checks run code from the change, so their job has no write permission. The comment job takes the script from the trunk and the report as data, which also means that the first pull request, the one that adds `ci/`, gets no comment.
- **Forks** get a read-only token, so the health comment fails there and the step ignores it. The same table is in the job summary.
- **Required check**: the job name of the fast lane (`verdict` in the template). Leave the full lane out of the required checks.

## GitLab

Template: [lanes.yml](../assets/gitlab/lanes.yml), included from `.gitlab-ci.yml` or merged into it. A `workflow` in the root file replaces the one of the include: then move the template's rules there.

- **One pipeline per push.** `workflow:rules` creates merge request pipelines and scheduled ones, and no branch pipeline for a feature branch.
- **`interruptible: true`** on the fast lane together with `auto_cancel: on_new_commit: interruptible`: the default, `conservative`, stops cancelling once any uninterruptible job has started.
- **Pipeline names.** `workflow:name` sets "Fast lane" and "Full lane"; `fullLane` in `lanes.json` holds the second one. The sentinel and the "already green" check find runs by it.
- **Tokens.** `CI_JOB_TOKEN` can read merge request notes but not write them, and cannot list pipelines. The checks run code from the change, so no token may be in their job. Create one project access token per job below and store each as a masked variable `GITLAB_TOKEN` with that **environment scope**; the template gives each job its environment, and `action: access` keeps it from counting as a deployment.

  | Environment scope | Role and scope of the token | Protected variable |
  |---|---|---|
  | `lane-comment` | Reporter, `api` | no: merge request pipelines run on unprotected branches |
  | `full-lane` | Reporter, `read_api`; without it every scheduled run does the work | yes |
  | `sentinel` | Developer, `api` and `write_repository`; Maintainer when `push` mode writes to a protected trunk | yes |

  Whoever can push a branch can edit the pipeline and read the first token, which is why its role is the lowest one that can comment. When even that is too much, delete the `comment` job: the report stays in the artifacts.
- **Schedules** are created in the UI or by API, one per cadence and branch, each with the variable `LANE` (`full` or `sentinel`).
- **"Pipelines must succeed"** in the merge request settings makes the fast lane required.
- **Merged results pipelines and merge trains** test a merge commit; `lanes.mjs` then compares with its first parent.

## Other forges

`lanes.mjs` needs only `git`: pass the base with `--base <target branch commit>` and it works on Bitbucket, Azure DevOps, Gitea, Forgejo, Jenkins or a plain server. Map five things to the platform: a run per change, cancel on a new push, a schedule, a required status, a place for `reports/lanes.md`. The skill's other parts then need these stand-ins:

| Part | Without an adapter |
|---|---|
| Measure | from the platform's API or its run list take, for the last 30 changes, the time from push to verdict, the job that ended last and the red share; write them to the file step 7 compares with |
| Health comment | attach `reports/lanes.md` to the run, or post it with the platform's own command |
| Compare in step 7 | take the same numbers the same way again and fill `assets/report.md` by hand; `stats.mjs --against` works only with an adapter |
| Sentinel | the platform's failure notification; the red checks are in the log line `LANES_RED [...]`, and `lanes.mjs --lane full --only <names>` repeats them |

`forge.mjs` serves `stats.mjs`, the comment and the sentinel. To add a platform, write one more adapter with the same methods as `github` and `gitlab` in that file and run every method once against a test repository. Add the platform's token variables to `FORGE_TOKENS` and its pipeline files to `ALWAYS_PROTECTED` in `sentinel.mjs` in the same change: without them the agent sees the token and may edit the pipeline.
