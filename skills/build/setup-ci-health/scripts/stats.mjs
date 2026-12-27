#!/usr/bin/env node
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { parseArgs } from 'node:util'

import { isEntry, openForge, remoteOf } from './forge.mjs'

const HELP = `Measures how long changes wait for CI. Reads the forge, changes nothing.

node stats.mjs --trunk <branch> [options]

  --trunk <branch>    the branch changes merge into
  --out <file>        save the numbers as JSON, for a later --against
  --against <file>    show the change since that file
  --workflow <name>   one workflow file (GitHub) or pipeline name (GitLab)
  --job <name>        required job for verdict and timing (repeat for more). Trunk run status stays unfiltered by job.
  --last <n>          commits to read, 100 by default, fewer when each starts many workflows
  --since, --until    ISO dates that bound the window

Prints a Markdown report. Needs a signed-in gh or glab, or GITHUB_TOKEN / GITLAB_TOKEN.`

const CONCURRENCY = 8
const HOUR_MS = 3_600_000
const DAY_MS = 24 * HOUR_MS
const MERGE_WINDOW_DAYS = 28
const MAX_MERGES = 500
const MAX_LISTED = 1000
const MAX_RUNS = 400
const SMALL_SAMPLE = 20
const RECENT = 30

export const quantile = (values, share) => {
  const sorted = values.filter(value => value !== null && value !== undefined).sort((a, b) => a - b)
  return sorted.length ? sorted[Math.max(0, Math.ceil(share * sorted.length) - 1)] : null
}

const median = values => quantile(values, 0.5)
const share = (part, whole) => (whole ? part / whole : null)
const sum = values => values.reduce((total, value) => total + (value ?? 0), 0)

const inParallel = async (items, work) => {
  const results = []
  let next = 0
  const worker = async () => {
    while (next < items.length) {
      const index = next++
      results[index] = await work(items[index])
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, worker))
  return results
}

const firstRuns = runs => {
  const byWorkflow = new Map()
  for (const run of runs) {
    const known = byWorkflow.get(run.workflow)
    if (!known || run.createdAt < known.createdAt) byWorkflow.set(run.workflow, run)
  }
  return [...byWorkflow.values()]
}

export const pickCommits = (runs, limit, listedAll) => {
  const bySha = new Map()
  for (const run of runs) bySha.set(run.sha, [...(bySha.get(run.sha) ?? []), run])
  const oldest = runs.at(-1)?.sha
  if (!listedAll && bySha.size > 1) bySha.delete(oldest)
  const picked = []
  let lookups = 0
  for (const all of bySha.values()) {
    const settled = firstRuns(all).filter(run => run.state !== 'skipped')
    if (!settled.length || !settled.every(run => ['green', 'red'].includes(run.state))) continue
    lookups += settled.length
    if (picked.length && (picked.length >= limit || lookups > MAX_RUNS)) break
    picked.push(settled)
  }
  return picked
}

const startOf = job => Date.parse(job.finishedAt) - (job.seconds ?? 0) * 1000

const criticalPath = jobs => {
  const byEnd = [...jobs].sort((a, b) => Date.parse(b.finishedAt) - Date.parse(a.finishedAt))
  const chain = []
  for (const job of byEnd) if (!chain.length || Date.parse(job.finishedAt) <= startOf(chain.at(-1))) chain.push(job)
  return chain.reverse()
}

const holderOf = jobs =>
  criticalPath(jobs).reduce((longest, job) => ((job.seconds ?? 0) > (longest.seconds ?? 0) ? job : longest))

export const redSpells = runs => {
  const hours = []
  const redSince = new Map()
  for (const run of [...runs].sort((a, b) => a.createdAt.localeCompare(b.createdAt))) {
    const line = JSON.stringify([run.event, run.workflow])
    const at = Date.parse(run.createdAt)
    if (run.state === 'red' && !redSince.has(line)) redSince.set(line, at)
    if (run.state !== 'green' || !redSince.has(line)) continue
    hours.push((at - redSince.get(line)) / HOUR_MS)
    redSince.delete(line)
  }
  return { hours, openSince: [...redSince.values()].sort((a, b) => a - b).map(since => new Date(since).toISOString()) }
}

export const toVerdicts = (commits, required = []) => {
  return commits
    .map(runs => {
      const all = runs.flatMap(run => run.jobs)
      const jobs = all.filter(job => job.finishedAt && job.state !== 'skipped')
      const selected = all.filter(job => required.includes(job.name))
      const known = required.every(name => selected.some(job => job.name === name))
        && selected.every(job => ['green', 'red'].includes(job.state))
      const gates = jobs.filter(job => required.length ? selected.includes(job) : job.blocking !== false)
      const complete = gates.length && known && (!required.length || selected.length === gates.length)
      let green = runs.every(run => run.state === 'green')
      if (required.length) {
        green = known ? true : null
        if (selected.some(job => job.state === 'red')) green = false
      }
      const sources = runs.filter(run => run.jobs.some(job => gates.includes(job)))
      const started = Math.min(...(sources.length ? sources : runs).map(run => Date.parse(run.createdAt)))
      const last = complete && [...gates].sort((a, b) => Date.parse(b.finishedAt) - Date.parse(a.finishedAt))[0]
      const reran = sources.some(run => run.reran) || gates.some(job => job.retriedGreen)
      return {
        createdAt: new Date(started).toISOString(),
        green,
        reran,
        seconds: last && !reran ? (Date.parse(last.finishedAt) - started) / 1000 : null,
        queued: complete ? Math.max(...gates.map(job => job.queued ?? 0)) : null,
        runnerSeconds: jobs.length ? sum(jobs.map(job => job.seconds)) : null,
        holder: last ? holderOf(gates).name : null,
        gates,
        jobs,
      }
    })
    .filter(verdict => required.length || verdict.jobs.length)
}

const jobTable = verdicts => {
  const byName = new Map()
  for (const verdict of verdicts)
    for (const job of verdict.jobs) byName.set(job.name, [...(byName.get(job.name) ?? []), job])
  const total = sum(verdicts.map(verdict => verdict.runnerSeconds))
  return [...byName]
    .map(([name, jobs]) => {
      const finished = jobs.filter(job => job.state !== 'canceled').map(job => job.seconds)
      return {
        name,
        runs: jobs.length,
        median: median(finished),
        p95: quantile(finished, 0.95),
        red: share(jobs.filter(job => job.state === 'red').length, jobs.length),
        canceled: share(jobs.length - finished.length, jobs.length),
        cost: share(sum(jobs.map(job => job.seconds)), total),
        holds: share(verdicts.filter(verdict => verdict.holder === name).length, verdicts.length),
      }
    })
    .sort((a, b) => b.cost - a.cost)
}

export const mergeFlow = (merges, { since, until } = {}, now = Date.now()) => {
  const end = Math.min(now, until ? Date.parse(until) : now)
  const start = since ? Date.parse(since) : end - MERGE_WINDOW_DAYS * DAY_MS
  const recent = merges.filter(({ mergedAt }) => Date.parse(mergedAt) >= start && Date.parse(mergedAt) <= end)
  const days = Math.max(1, (end - start) / DAY_MS)
  return {
    window: { from: new Date(start).toISOString(), until: new Date(end).toISOString() },
    perDay: recent.length / ((days * 5) / 7),
    openHours: median(recent.map(change => (Date.parse(change.mergedAt) - Date.parse(change.openedAt)) / HOUR_MS)),
  }
}

const LOG = ['-c', 'core.quotePath=false', 'log', '--first-parent', '-m', '--since=90.days.ago', '--name-only']

const logOf = ref => {
  try {
    return execFileSync('git', [...LOG, '--format=%x00%an', ref, '--'], {
      encoding: 'utf8',
      maxBuffer: 256 << 20,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    })
  } catch {
    return ''
  }
}

const hotFiles = trunk => {
  const log = logOf(`${remoteOf()}/${trunk}`) || logOf(trunk)
  const commits = log.split('\0').slice(1)
  const files = new Map()
  for (const commit of commits) {
    const [author, ...names] = commit.split('\n').filter(Boolean)
    for (const name of new Set(names)) {
      const entry = files.get(name) ?? { name, commits: 0, authors: new Set() }
      entry.commits++
      entry.authors.add(author)
      files.set(name, entry)
    }
  }
  return [...files.values()]
    .filter(file => file.commits >= 3)
    .sort((a, b) => b.commits - a.commits)
    .slice(0, 12)
    .map(file => ({ name: file.name, authors: file.authors.size, share: file.commits / commits.length }))
}

const day = value => value.slice(0, 10)
const missing = value => value === null || value === undefined
const time = value => {
  if (missing(value)) return 'n/a'
  const whole = Math.round(value)
  return whole < 60 ? `${whole} s` : `${Math.floor(whole / 60)} m ${String(whole % 60).padStart(2, '0')} s`
}
const percent = value => (missing(value) ? 'n/a' : `${Math.round(value * 100)}%`)
const decimal = value => (missing(value) ? 'n/a' : value.toFixed(1))

const ROWS = [
  ['Verdict, median', 'verdictMedian', time],
  ['Verdict, p95', 'verdictP95', time],
  ['Green verdicts only, median', 'greenMedian', time],
  ['Longest queue before a job, median', 'queueMedian', time],
  ['Runner time per verdict, median', 'runnerMedian', time],
  ['Red verdicts among known results', 'redShare', percent],
  ['Rerun before the verdict (flake signal)', 'rerunShare', percent],
  ['Red trunk runs across all jobs', 'trunkRedShare', percent],
  ['Hours from a red trunk run to the next green one, median', 'trunkRedHours', decimal],
  ['Merges per working day', 'mergesPerDay', decimal],
  ['Hours a change stays open, median', 'openHours', decimal],
]

const shift = (before, after) => {
  if (!before || missing(after)) return ''
  const delta = Math.round((after / before - 1) * 100)
  return `${delta > 0 ? '+' : ''}${delta}%`
}

const SOURCES = { changes: 'pull or merge requests', pushes: 'pushes to the trunk' }

const span = ({ source, verdicts, green, unknown = 0, timed, from, to, required, trunkRuns, trunkWindow }) => {
  const scope = required?.length ? 'Required jobs: ' + required.join(', ') : 'Overall run verdicts'
  const counts = Object.entries(trunkRuns ?? {}).filter(([, run]) => run.total)
    .map(([event, run]) => `${event} ${run.red}/${run.total} red`)
  const range = trunkWindow ? `, ${trunkWindow.from} to ${trunkWindow.to}` : ''
  const trunk = counts.length ? `. Trunk runs (all jobs${range}): ${counts.join(', ')}` : ''
  return `${verdicts} verdicts on ${SOURCES[source]} (${green} green, ${unknown} unknown, ${timed} timed without a rerun), ${from} to ${to}. ${scope}${trunk}`
}

const scopeOf = ({ repo, window }) => JSON.stringify([
  repo, window.source, window.trunk, window.workflow, [...new Set(window.required ?? [])].sort(),
])

const warnings = (now, before) => [
  ...(now.window.unknown
    ? ['Missing, skipped, canceled or unfinished required jobs leave results unknown unless a required job already failed. Check suite selection.']
    : []),
  ...(now.redSince?.length
    ? [
        `At the end of this window the last trunk run is red in ${now.redSince.length} workflow(s), the oldest since ${day(now.redSince[0])}. That time is not in the hours above.`,
      ]
    : []),
  ...(now.window.timed < SMALL_SAMPLE
    ? [`Only ${now.window.timed} timed verdicts: read the median as an example, not as a trend.`]
    : []),
  ...(now.window.source === 'pushes'
    ? ['No request runs were found, so these are pushes to the trunk. Leave out release runs with `--workflow`.']
    : []),
  ...(before && scopeOf(before) !== scopeOf(now)
    ? ['Different scopes or missing baseline selectors. Changes omitted. Match repository, source, trunk, workflow and required jobs.']
    : []),
]

const mergeSpan = ({ mergeWindow }) =>
  mergeWindow ? `${mergeWindow.from} to ${mergeWindow.until}` : 'unknown in this baseline'

const summaryTable = (now, before) =>
  before
    ? [
        `Before: ${span(before.window)}. After: ${span(now.window)}.`,
        '',
        `Merge windows (UTC). Before: ${mergeSpan(before.window)}. After: ${mergeSpan(now.window)}.`,
        '',
        '| | Before | After | Change |',
        '|---|---|---|---|',
        ...ROWS.map(([label, key, format]) => {
          const [was, is] = [before.summary[key], now.summary[key]]
          return `| ${label} | ${format(was)} | ${format(is)} | ${scopeOf(before) === scopeOf(now) ? shift(was, is) : ''} |`
        }),
      ]
    : [
        `${span(now.window)}.`,
        '',
        `Merge window (UTC): ${mergeSpan(now.window)}.`,
        '',
        '| | Value |',
        '|---|---|',
        ...ROWS.map(([label, key, format]) => `| ${label} | ${format(now.summary[key])} |`),
      ]

const pathRows = ({ name, url, waited, seconds, steps }) => {
  const label = name.replaceAll('|', '\\|')
  return [
    ...(waited >= 1 ? [`| wait before ${label} | ${time(waited)} |`] : []),
    `| [${label}](${url}) | ${time(seconds)} |`,
    ...steps.map(step => `| - ${step.name.replaceAll('|', '\\|')} | ${time(step.seconds)} |`),
    ...(steps.length ? [] : ['| - no steps: the log is gone or cannot be read | |']),
  ]
}

export const render = (stats, before) => {
  const lines = [
    `# CI numbers: ${stats.repo}`,
    '',
    ...summaryTable(stats, before),
    ...warnings(stats, before).flatMap(line => ['', `> ${line}`]),
    '',
    '## Jobs, most runner time first',
    '',
    '"Holds the verdict" is the share of verdicts where this job was the longest on the path to the end: cut it first. Median and p95 leave out canceled jobs.',
    '',
    '| Job | Runs | Median | p95 | Red | Canceled | Runner time | Holds the verdict |',
    '|---|---|---|---|---|---|---|---|',
    ...stats.jobs.slice(0, 20).map(job => {
      const shares = [job.red, job.canceled, job.cost, job.holds].map(percent)
      const cells = [job.runs, time(job.median), time(job.p95), ...shares]
      return `| ${job.name.replaceAll('|', '\\|')} | ${cells.join(' | ')} |`
    }),
  ]
  if (stats.path)
    lines.push(
      '',
      '## Critical path of a typical verdict',
      '',
      `The ${stats.path.green ? 'green' : 'red'} verdict of ${day(stats.path.createdAt)}, ${time(stats.path.seconds)}, is closest to the median among the last ${RECENT} timed verdicts. The path is inferred from job times. Steps under a second are left out.`,
      '',
      '| Part | Time |',
      '|---|---|',
      ...stats.path.jobs.flatMap(pathRows),
    )
  if (stats.hotFiles.length)
    lines.push(
      '',
      '## Files most trunk commits touch, last 90 days',
      '',
      '| File | Trunk commits | Authors |',
      '|---|---|---|',
      ...stats.hotFiles.map(file => `| ${file.name} | ${percent(file.share)} | ${file.authors} |`),
    )
  return `${lines.join('\n')}\n`
}

const typicalPath = async (forge, verdicts) => {
  const timed = verdicts.filter(verdict => !missing(verdict.seconds))
  if (!timed.length) return null
  const middle = median(timed.map(verdict => verdict.seconds))
  const recent = timed.sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, RECENT)
  const distance = verdict => Math.abs(verdict.seconds - middle)
  const typical = recent.reduce((best, verdict) => (distance(verdict) < distance(best) ? verdict : best))
  const path = criticalPath(typical.gates)
  const jobs = await inParallel(path, async job => {
    const before = path[path.indexOf(job) - 1]
    const freeAt = Date.parse(before ? before.finishedAt : typical.createdAt)
    const steps = await forge.steps(job).catch(() => [])
    return {
      name: job.name,
      url: job.url,
      waited: Math.max(0, (startOf(job) - freeAt) / 1000),
      seconds: job.seconds,
      steps: steps.filter(step => step.seconds >= 1),
    }
  })
  return { createdAt: typical.createdAt, green: typical.green, seconds: typical.seconds, jobs }
}

const collect = async ({ trunk, workflow: name, required, limit, since, until }) => {
  const forge = openForge()
  const inWindow = run => (!since || run.createdAt >= since) && (!until || run.createdAt < until)
  const [changeRuns, trunkRuns, merges] = await Promise.all([
    forge.runs({ name, change: true, limit: MAX_LISTED }),
    forge.runs({ name, branch: trunk, limit: Math.max(limit, 100) }),
    forge.merged(trunk, MAX_MERGES),
  ])
  const verdictsOf = async found => {
    const commits = pickCommits(found.filter(inWindow), limit, found.length < MAX_LISTED)
    const jobs = new Map(await inParallel(commits.flat(), async run => [run.id, await forge.jobs(run)]))
    return toVerdicts(commits.map(runs => runs.map(run => ({ ...run, jobs: jobs.get(run.id) }))), required)
  }
  const onChanges = await verdictsOf(changeRuns)
  const verdicts = onChanges.length ? onChanges : await verdictsOf(trunkRuns.filter(run => run.event === 'push'))
  if (!verdicts.length) throw new Error('no finished runs on requests or on pushes to the trunk in this window')
  const dates = verdicts.map(verdict => verdict.createdAt).sort()
  const settled = trunkRuns.filter(inWindow).filter(run =>
    ['green', 'red'].includes(run.state) && ['push', 'schedule'].includes(run.event))
  const trunkDates = settled.map(run => run.createdAt).sort()
  const trunkCounts = { push: { total: 0, red: 0 }, schedule: { total: 0, red: 0 } }
  for (const run of settled) {
    trunkCounts[run.event].total++
    if (run.state === 'red') trunkCounts[run.event].red++
  }
  const flow = mergeFlow(merges, { since, until })
  const spells = redSpells(settled)
  const greens = verdicts.filter(verdict => verdict.green)
  const reds = verdicts.filter(verdict => verdict.green === false).length
  const known = greens.length + reds
  const waits = verdicts.map(verdict => verdict.seconds)
  const jobs = jobTable(verdicts)
  return {
    repo: forge.repo,
    window: {
      source: onChanges.length ? 'changes' : 'pushes',
      trunk,
      workflow: name,
      mergeWindow: flow.window,
      required,
      trunkRuns: trunkCounts,
      trunkWindow: trunkDates.length ? { from: day(trunkDates[0]), to: day(trunkDates.at(-1)) } : null,
      unknown: verdicts.length - known,
      verdicts: verdicts.length,
      green: greens.length,
      timed: waits.filter(wait => !missing(wait)).length,
      from: day(dates[0]),
      to: day(dates.at(-1)),
    },
    summary: {
      verdictMedian: median(waits),
      verdictP95: quantile(waits, 0.95),
      greenMedian: median(greens.map(verdict => verdict.seconds)),
      queueMedian: median(verdicts.map(verdict => verdict.queued)),
      runnerMedian: median(verdicts.map(verdict => verdict.runnerSeconds)),
      redShare: share(reds, known),
      rerunShare: share(verdicts.filter(verdict => verdict.reran).length, verdicts.length),
      trunkRedShare: share(settled.filter(run => run.state === 'red').length, settled.length),
      trunkRedHours: median(spells.hours),
      mergesPerDay: flow.perDay,
      openHours: flow.openHours,
    },
    jobs,
    redSince: spells.openSince,
    path: await typicalPath(forge, verdicts),
    hotFiles: hotFiles(trunk),
  }
}

const main = async () => {
  const { values } = parseArgs({
    options: {
      trunk: { type: 'string' },
      workflow: { type: 'string' },
      job: { type: 'string', multiple: true },
      last: { type: 'string', default: '100' },
      since: { type: 'string' },
      until: { type: 'string' },
      against: { type: 'string' },
      out: { type: 'string' },
      help: { type: 'boolean' },
    },
  })
  if (values.help) return console.log(HELP)
  if (!values.trunk) throw new Error('--trunk <branch> is missing: the branch changes merge into')
  const { trunk, workflow, since, until } = values
  if (!(Number(values.last) >= 1)) throw new Error('--last is a number of commits, 1 or more')
  const before = values.against && JSON.parse(readFileSync(values.against, 'utf8'))
  const stats = await collect({ trunk, workflow, required: values.job, since, until, limit: Number(values.last) })
  console.log(render(stats, before))
  if (!values.out) return
  mkdirSync(dirname(values.out), { recursive: true })
  writeFileSync(values.out, JSON.stringify(stats, null, 2))
  console.log(`Saved: ${values.out}`)
}

if (isEntry(import.meta.url))
  await main().catch(error => {
    console.error(`stats: ${error.message}`)
    process.exitCode = 1
  })
