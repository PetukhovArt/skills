# Merge flow: fewer conflicts, shorter queues

## The queue decision

A merge queue (GitHub) or merge train (GitLab) tests each change on top of those ahead. It can catch conflicts covered by the queued checks and costs another verdict per merge.

Estimate capacity for the proposed fast lane over the measurement window:

- `M` is the maximum merge count in a rolling hour from merge timestamps.
- `V` is the measured verdict duration in minutes, or a labelled estimate for the proposed pipeline.
- `R` is the number of complete verdicts that can run concurrently given runner capacity, per-verdict jobs and queue limits.

Verify queue availability and limits in project settings. If any input is unknown, name it and defer the recommendation. Treat these inequalities as a first capacity check:

- `M × V < 60`: a queue works even one at a time.
- `M × V < 60 × R`: it works while the platform tests several positions at once. One failure restarts everyone behind it, so the red share of verdicts must be low.
- Otherwise the queue is the bottleneck. Shorten the verdict or add runners first.

| Situation | Choice |
|---|---|
| The arithmetic holds and the full lane is red from combined changes more than once a week | Recommend enabling the queue if those failures are covered by its checks |
| Escapes from combined changes are rare | No queue. The next full lane finds them, and the list of suspects is short |
| The platform has no queue for this project | The same, plus "branch must be up to date" only if `M × V` is small |

With a queue, the fast lane is what runs in it. Keep the full lane out: one slow job stops everyone. "Merge immediately" in GitLab restarts the train for all.

## Files where changes collide

`stats.mjs` lists the files most trunk commits touch. A file in a large share of commits is a conflict waiting for two people. By kind:

| File | What removes the conflict |
|---|---|
| Changelog | one small file per change, joined at release |
| Lock file | regenerate it after a rebase, never merge it by hand; one bot updates dependencies |
| Generated code, snapshots, baselines | regenerate in one command; `merge=ours` in `.gitattributes` plus a check that they are current |
| Registry, list of routes, one file that re-exports everything | each feature registers itself in its own folder |
| Translations | one file per feature |
| A large class or store | split it along the parts that change separately; an architecture check keeps them apart |
| Version field | written by the release job, not in changes |

## Smaller and younger changes

Conflicts grow with the time a change stays open. When the median is over a day, look at what it waits for: the verdict, a reviewer, or its own size.

- Comments a check could have made go to [new checks](checks.md), so review starts at design.
- Squash with a linear history keeps `git log` one line per change, and the list of suspects after a red run short.
- Rebase right before the merge, not after each push to the trunk: each rebase costs a verdict.
