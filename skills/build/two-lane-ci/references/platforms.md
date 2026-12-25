# Platforms: pipeline files and their traps

- [GitHub](#github)
- [GitLab](#gitlab)
- [Other forges](#other-forges)

The pipeline file stays thin: checkout, toolchain, one `lanes.mjs` line. What runs is decided in `lanes.json`, so it is the same locally and testable without a push. Replace the `SETUP` step of each template with the project's toolchain and dependency cache.

**Several operating systems.** The fast lane runs on the one most of the team ships on, usually Linux; the full lane is a matrix of the same `lanes.mjs` line over all of them, with the OS in the name of the uploaded report. A check that breaks on one OS often (paths, shells, native modules) stays in the fast lane as a second small job.

**Direct pushes to the trunk.** A lane that runs on requests never sees them. Either protect the trunk with the required check, or add a push to the trunk as a trigger of the fast lane; there it compares with the previous commit: `--base HEAD^`.

**A step that is an action or a service** (a composite action, a container, a benchmark that posts a comment) cannot be a `lanes.mjs` command. It stays a separate job, triggered by its own files, and is listed next to the lane in the plan.

## GitHub

Templates: [fast-lane.yml](../assets/github/fast-lane.yml), [full-lane.yml](../assets/github/full-lane.yml), [sentinel.yml](../assets/github/sentinel.yml).

- **Select inside the lane, not with `paths`.** A required workflow skipped by a path filter stays pending and blocks the merge. A lane that finds nothing to do reports green.
- **`fetch-depth: 2`.** A pull request run checks out the merge commit; its first parent is the trunk, and the difference is exactly the change.
- **`merge_group`** must be a trigger of every required workflow before a merge queue is turned on, or the queue waits for a check that never reports.
- **`schedule`** runs on the default branch only, can be late, most of all at the start of an hour, and is turned off in a public repository after 60 days without activity. For a release branch, a scheduled job calls `gh workflow run full-lane.yml --ref <branch>`.
- **`GITHUB_TOKEN` and new pull requests.** Checks on a pull request opened with it wait for someone to press "Approve workflows to run". For fixes that verify themselves, give the sentinel a GitHub App token or a fine-grained personal token with contents, pull requests and issues.
- **Forks** get a read-only token, so the health comment fails there and the step ignores it. The same table is in the job summary.
- **Required check**: the job name of the fast lane (`verdict` in the template). Leave the full lane out of the required checks.

## GitLab

Template: [lanes.yml](../assets/gitlab/lanes.yml), included from `.gitlab-ci.yml` or merged into it.

- **One pipeline per push.** `workflow:rules` creates merge request pipelines and scheduled ones, and no branch pipeline for a feature branch.
- **`interruptible: true`** on the fast lane together with `auto_cancel: on_new_commit: interruptible`: the default, `conservative`, stops cancelling once any uninterruptible job has started.
- **Pipeline names.** `workflow:name` sets "Fast lane" and "Full lane"; `fullLane` in `lanes.json` holds the second one. The sentinel and the "already green" check find runs by it.
- **Token.** `CI_JOB_TOKEN` can read merge request notes but not write them, and cannot list pipelines. Create a project access token with the `api` scope and store it as the masked variable `GITLAB_TOKEN`.
- **Protected variables** are missing from pipelines of unprotected branches. The comment needs `GITLAB_TOKEN` in merge request pipelines, so leave that one masked but not protected, or give up the comment and keep the artifact.
- **Schedules** are created in the UI or by API, one per cadence and branch, each with the variable `LANE` (`full` or `sentinel`).
- **"Pipelines must succeed"** in the merge request settings makes the fast lane required.
- **Merged results pipelines and merge trains** test a merge commit; `lanes.mjs` then compares with its first parent.

## Other forges

`lanes.mjs` needs only `git`: pass the base with `--base <target branch commit>` and it works on Bitbucket, Azure DevOps, Gitea, Forgejo, Jenkins or a plain server. Map five things to the platform: a run per change, cancel on a new push, a schedule, a required status, a place for `reports/lanes.md`.

`forge.mjs` serves `stats.mjs`, the comment and the sentinel. To add a platform, write one more adapter with the same methods as `github` and `gitlab` in that file and run every method once against a test repository. Until it exists, use the lanes with the platform's own failure notifications and take the numbers of step 1 from its UI or API.
