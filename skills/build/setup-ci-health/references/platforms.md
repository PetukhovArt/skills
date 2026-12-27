# Platforms: pipeline files and their traps

- [Targeted edits](#targeted-edits)
- [Lane integration](#lane-integration)
- [A project without Node](#a-project-without-node)
- [A release waits for the checks](#a-release-waits-for-the-checks)
- [GitHub](#github)
- [GitLab](#gitlab)
- [Other forges](#other-forges)

## Targeted edits

For an existing pipeline, prefer its own jobs and include [Health](health.md), [no new debt](checks.md#no-new-debt) and any selected [Sentinel setup](sentinel-setup.md) in the plan. Save a table beside the measurements giving the file, edit, expected effect and proof for each change. Show the plan and wait for explicit approval. Then make one change per edit and record its evidence.

- Apply only the [approved test changes](test-deslop.md#agree-and-prove) in a separate edit. Verify the whole batch before keeping it.
- Add each new check to an existing job. Plant a violation in a scratch branch, see the named failure and restore green.
- For a tool change, verify the agreed rule coverage and compare times on the same files.
- For a [release gate](#a-release-waits-for-the-checks), test the dependency without publishing.
- For a document skip, select checks inside the job. Verify a docs-only change still reports the required status and a source change still runs the checks.
- For a speed change, use the [timing comparison](rollout.md#timing-comparison) with the original measurement method. Record the result beside the target.

Complete the [handoff](../assets/report.md) after proving each edit, card publication and any selected Sentinel integration. If blocked, record the missing evidence and next measurement in the plan.

## Lane integration

In the templates below, substitute the selected folder for `ci/` in every command and checkout. Use the chosen runner command and replace setup placeholders with the project's toolchain and dependency cache. Keep check selection in `lanes.json`.

**Several operating systems.** Run the fast lane on the primary target and the full lane across supported systems. Give uploaded reports distinct names per OS. Keep checks that often break on one OS in a second fast job for that OS.

**Direct pushes to the trunk.** A lane that runs on requests never sees them. Either protect the trunk with the required check, or add a push to the trunk as a trigger of the fast lane: `lanes.mjs` then compares with the trunk before the push, so every commit of the push is covered.

**Full lane on push.** If selected, enable the commented trunk push trigger in the template and remove any schedule it replaces.

**The runner's shell.** The templates are written for a POSIX shell. On a Windows runner GitHub needs `shell: bash` for the one step that has an `if` (the template sets it); GitLab runs PowerShell, and the template's lines are plain commands that work there.

**Already green.** With the optional skip enabled, a scheduled full run can reuse a successful run on the same commit less than 20 hours old. The 20-hour default leaves four hours of margin before a daily refresh. Disable reuse if the accepted freshness window is shorter, event sources differ or a successful job can skip the suite. Keep the report artifact so the adapter can distinguish work from a skip. For time-sensitive checks such as vulnerability scans, verify the longest gap including weekends and skipped runs.

**A step that is an action or a service** (a composite action, a container, a benchmark that posts a comment) cannot be a `lanes.mjs` command. It stays a separate job, triggered by its own files, and is listed next to the lane in the plan.

## A project without Node

Two ways, and the user picks: the lane runner [in the project's own language](porting.md), or the ready scripts plus the `node` program. The scripts are plain files without packages, so the second way brings no `package.json` and no install step, only the program, 20 or newer:

- GitHub: hosted runners already have it. On your own runners or in a job `container`, add `actions/setup-node` to the `SETUP` step.
- GitLab and other container runners: use the project's own image and add the program to it: `COPY --from=node:24-slim /usr/local/bin/node /usr/local/bin/node` in an image based on Debian or Ubuntu, the system package in others.
- Hooks on people's machines: when the team has no Node, keep the hooks on the project's own tools and leave the lanes to CI.

## A release waits for the checks

When the user selects a release gate, make publishing depend on successful checks for the same commit.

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

On GitLab add the required check jobs to the publishing job's existing `needs`. Preserve its build dependencies and artifact transfers. Match check rules to every publishing trigger, including tags. A missing or optional job cannot enforce the gate. Keep the build independent when only publication needs to wait.

For a `diffOnly` check, verify the fast lane covered the change before merge. Account for direct pushes separately.

Replace publication with a harmless stand-in on a scratch branch. For each distinct trigger verify that failed or missing required checks block publication, then confirm a passing run can read the expected artifact from the same commit.

## GitHub

Templates: [fast-lane.yml](../assets/github/fast-lane.yml), [full-lane.yml](../assets/github/full-lane.yml), [sentinel.yml](../assets/github/sentinel.yml).

- **Select inside the lane, not with `paths`.** A required workflow skipped by a path filter stays pending and blocks the merge. A lane that finds nothing to do reports green.
- **`fetch-depth: 2`.** A pull request run checks out the merge commit; its first parent is the trunk, and the difference is exactly the change. A push of several commits or a merge queue needs an older base, which the script fetches in a public repository; in a private one set `fetch-depth: 0` for those triggers.
- **`merge_group`** must be a trigger of every required workflow before a merge queue is turned on, or the queue waits for a check that never reports.
- **`schedule`** runs on the default branch only, can be late, most of all at the start of an hour, and is turned off in a public repository after 60 days without activity. For a release branch, a scheduled job calls `gh workflow run full-lane.yml --ref <branch>`.
- **`GITHUB_TOKEN` and new pull requests.** Checks on a pull request opened with it wait for someone to press "Approve workflows to run". For fixes that verify themselves, give the sentinel a GitHub App token or a fine-grained personal token: Actions read, Issues write, Contents and Pull requests write (read is enough in `notify`).
- **Health.** Run checks read-only. For the template set the trusted repository variable `HEALTH_PUBLISHER_ID` to the verified numeric ID of the bot that posts with the workflow token. For the standard GitHub Actions bot, run `gh api "users/github-actions[bot]" --jq .id` against the target host. For a custom GitHub App, substitute its bot login (usually `<app-slug>[bot]`). Use the account ID from that lookup, never the app or installation ID. Verify by reading the author of a scratch comment created with the actual publishing token. The publisher loads the trusted base script and treats the report as data. For bootstrapping before the script reaches the base, forks and other restricted requests use the [trusted fallback](health.md#publish-and-verify).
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

  Any contributor able to edit CI can expose an unprotected variable. Use the template's comment job only in a trusted environment. Otherwise put the writer in a separate trusted integration and follow [card publication](health.md#publish-and-verify).
- **Schedules** are created in the UI or by API, one per cadence and branch, each with the variable `LANE` (`full` or `sentinel`).
- **"Pipelines must succeed"** in the merge request settings makes the fast lane required.
- **Merged results pipelines and merge trains** test a merge commit; `lanes.mjs` then compares with its first parent.

## Other forges

Use Git and the chosen runner with `--base <target branch commit>`. Map five things to the platform: a run per change, cancellation on a new push, a schedule, a required status and a place for `reports/lanes.md`. Use these fallbacks for missing capabilities:

| Part | Without an adapter |
|---|---|
| Measure | From the CI API or run list, collect up to 30 recent changes. Save the window, sample size, push-to-verdict times, last job and red share outside the repo. Include job timings and logs when available |
| Health card | publish through the provider's request API or native request summary and verify it |
| Compare timing | repeat the same collection and fill the report by hand. Only use `stats.mjs --against` with its own JSON baseline and a working adapter |
| Sentinel | implement the [monitor contract](sentinel-setup.md) using the provider's run and job data |

If the approved scope includes a new forge adapter, implement the existing interface in `forge.mjs` and exercise every method against a test repository. In the same change add the platform's token variables to `FORGE_TOKENS` and its pipeline files to `ALWAYS_PROTECTED` in `sentinel.mjs`.
