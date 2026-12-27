# Bundled issue and repair driver

Use this component only for the lane runner with forge issues. For deployment, trigger selection, escalation and the four authority levels follow [Sentinel setup](sentinel-setup.md).

- [Installation](#installation)
- [What one round does](#what-one-round-does)
- [Modes](#modes)
- [Where it runs](#where-it-runs)
- [The agent command](#the-agent-command)
- [Settings](#settings)
- [Safety](#safety)

## Installation

Copy `sentinel.mjs`, `forge.mjs` and `lanes.mjs` from the bundled scripts into the same trusted directory. Include `lanes.json` or pass its path with `--config`. In either repair mode copy [fixer-brief.md](../scripts/fixer-brief.md) alongside them or set `sentinel.brief` to a nonempty file relative to the project root. Run `node ci/sentinel.mjs --dry-run` with the selected directory and configuration before enabling a trigger. The driver checks the brief before it opens any incident.

`node ci/sentinel.mjs` makes one round; `--every <minutes>` repeats it; `--dry-run` prints the decision and changes nothing, on the forge or in the clone. All state is on the forge (the issue, its comments, the fix branch), so rounds can run from anywhere, but only from one place at a time.

## What one round does

1. Checks the newest full lane per branch for the selected event. Manual runs and request runs are excluded. Pending or skipped runs cannot close issues. Missing or pending required jobs prevent repair and recovery. With explicit `requiredJobs`, only those jobs determine the verdict and supply failure logs. Without them the driver follows the overall run.
2. Green closes only an incident with matching branch, workflow, event and required job names. When upgrading, reconcile old branch-only issues manually after verifying the matching jobs.
3. Red: opens an issue with the red checks, the end of each log, and the changes merged since the last green run. A second red commit adds a comment to the same issue.
   A run without a named red check (a lost runner or a low health score) gets an issue and no agent. In `notify` the round ends with the report. The remaining steps apply only to eligible repair attempts.
4. Runs the red checks at that commit in a separate worktree. Start repair only if the same set of named checks fails. A pass or a different set leaves the incident open for diagnosis. One pass cannot establish a flaky test or recovery.
5. Starts the agent with [fixer-brief.md](../scripts/fixer-brief.md).
6. Checks the result: it changed something, touched no protected file, stayed under `maxFiles`, passes the red checks and the fast lane.
7. Publishes by `mode`, or puts the reason and the rejected patch into the issue.

While a fix is open for review, nothing new starts.

## Modes

| `mode` | Effect | Use it when |
|---|---|---|
| `notify` | the issue only | default until repair is authorized |
| `pr` | a pull or merge request with the fix | verified repair requests are approved |
| `push` | the fix goes to the trunk; if the trunk moved, it is rebased and verified again; if the push is refused, a request is opened | all [direct push prerequisites](sentinel-setup.md#agree-on-deployment) hold |

## Where it runs

- **A CI job** after the full lane (GitHub: [sentinel.yml](../assets/github/sentinel.yml); GitLab: a schedule with `LANE=sentinel`). Nobody's computer has to be on. Only repair modes need agent credentials in CI.
- **A machine of the team**: `--every 10` under the system's scheduler or service manager, with a signed-in `gh` or `glab` and the agent's own login. The right choice when the full lane needs hardware or a network that CI does not have.

A sentinel on Linux cannot repeat a failure of a Windows build. Run it on the OS of the checks it guards, or leave those checks to people.

## The agent command

For `pr` and `push`, start a fresh agent session in the repair worktree. Choose a command that edits files unattended and exits. The prompt is appended as the last argument. To place it elsewhere, quote the placeholder as in `<agent> --message "{prompt}" --yes`. Verify the installed command supports noninteractive execution, limited permissions, a working directory and a bounded runtime.

Allow the commands that `lanes.json` runs and nothing that publishes.

Project knowledge belongs in a copy of the brief: set `sentinel.brief` to its path and add the commands, generated files and conventions a newcomer would need.

## Settings

| Key of `sentinel` | Default |
|---|---|
| `mode` | `notify` |
| `agent` | required unless `mode` is `notify` |
| `setup` | none; the install command for a fresh worktree |
| `runner` | `node <this folder>/lanes.mjs`; the command of a [ported runner](porting.md), called from the project root |
| `event` | Set `push` or `schedule`. Use a separate config per suite. Legacy configs select the latest eligible event only. |
| `requiredJobs` | empty for legacy configs. Set exact job names for the full suite |
| `branches` | the trunk; add release branches here |
| `protected` | Additional positive path globs. Required for `push`. The driver always protects common test paths, snapshot files, pipeline controls, `CODEOWNERS` and its own folder. |
| `maxFiles` | 15 by default to keep a repair small enough for a focused review |
| `maxAttempts` | 2 |
| `timeoutMinutes` | 45, for each command |
| `label` | `ci-sentinel` |
| `title` | `fix: {checks} on {branch}`; match the project's commit rules |
| `brief` | the bundled one |
| `mention` | `false`; `true` pings the authors of the suspects |

In both repair modes, a test change needs a person. Add project-specific test paths, fixtures, baselines, build files and check configs to `protected`. Inspect the built-in patterns in [sentinel.mjs](../scripts/sentinel.mjs) and compare them with tracked files. Prove an attempted test edit is rejected. Where tests share files with product code, protect those files or keep repairs disabled until a trusted guard covers them.

## Safety

- `setup`, the checks and the agent run without `GITHUB_TOKEN`, `GH_TOKEN`, `GITLAB_TOKEN`, `CI_JOB_TOKEN` and every variable that contains one of their values; only the sentinel publishes. When `setup` needs a private registry, give it a read-only token under a name of its own.
- The sentinel repeats only checks that `lanes.json` names, whatever a log says. Its own git runs no hooks, and it publishes nothing when the git configuration changed while the agent or a check ran. In CI it also takes the job token out of the remote's address.
- That guards against accidents and simple tricks, not against hostile code: all of it runs as one user on one machine, and a process can look into another one or into the git config. The job repeats code that is already merged. Where merged code is not trusted, stay in `notify`, which runs none of it.
- The template asks only for what `notify` needs. Raise its permissions together with the mode. On a personal machine the agent can still reach a signed-in `gh` or `glab`, so leave them out of its allowed commands.
- Set `persist-credentials: false` on the checkout, or git keeps a token the agent can use.
- Titles of changes and log text reach the agent's prompt files. They come from merged code; still, a public repository should stay in `notify` or `pr`.
- To stop it: disable the workflow or the schedule. A half-done attempt leaves an issue comment and, at worst, a folder in the system's temp directory.
