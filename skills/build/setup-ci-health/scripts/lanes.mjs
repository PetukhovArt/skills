#!/usr/bin/env node
import { execFileSync, spawn } from 'node:child_process'
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'

import { isEntry, MARKER, recentGreen, remoteOf } from './forge.mjs'

const HELP = `Runs the checks of lanes.json that a change can break, or all of them.

node lanes.mjs [options]

  --lane fast|full    fast (default) follows the diff, full runs everything
  --list              plan without executing checks. Git may fetch a missing base into this clone
  --only <a,b>        only these checks
  --base <commit>     compare with this commit instead of the detected one
  --jobs <n>          checks at once
  --config <file>     lanes.json next to this script by default
  --skip-if-green     on a scheduled run, stop when this commit is already green
  --reports <folder>  where lanes.md and lanes.json go, reports/ by default

Exit code: 0 green, 1 red, 2 a broken config or option.`

export const RED_LINE = 'LANES_RED'
export const LOW_HEALTH = 'LANES_LOW_HEALTH'

const HOME = 'https://github.com/PetukhovArt/skills'
const LANES = ['fast', 'full']
const MAX_COMMAND = process.platform === 'win32' ? 7000 : 100_000
const CONFIG_KEYS = ['trunk', 'fullLane', 'budget', 'jobs', 'runAll', 'checks', 'health', 'credit', 'sentinel']
const CHECK_KEYS = ['name', 'run', 'all', 'when', 'lanes', 'perFile', 'diffOnly', 'report', 'metric', 'timeout', 'lock']
const METRIC_KEYS = ['count', 'number', 'good', 'bad', 'weight']

class ConfigError extends Error {}

const git = (...args) =>
  execFileSync('git', ['-c', 'core.quotePath=false', ...args], {
    encoding: 'utf8',
    maxBuffer: 256 << 20,
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  })

const tryGit = (...args) => {
  try {
    return git(...args).trim()
  } catch {
    return ''
  }
}

const globToRegExp = glob => {
  let out = ''
  let depth = 0
  for (let i = 0; i < glob.length; i++) {
    const char = glob[i]
    if (char === '*' && glob[i + 1] === '*') {
      i++
      if (glob[i + 1] === '/') {
        i++
        out += '(?:.*/)?'
      } else out += '.*'
    } else if (char === '*') out += '[^/]*'
    else if (char === '?') out += '[^/]'
    else if (char === '{') {
      depth++
      out += '(?:'
    } else if (char === '}' && depth) {
      depth--
      out += ')'
    } else if (char === ',' && depth) out += '|'
    else out += char.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&')
  }
  return new RegExp(`^${out}$`)
}

export const matcher = globs => {
  const wanted = globs.filter(glob => !glob.startsWith('!')).map(globToRegExp)
  const unwanted = globs.filter(glob => glob.startsWith('!')).map(glob => globToRegExp(glob.slice(1)))
  const any = !wanted.length && unwanted.length > 0
  return file => (any || wanted.some(rule => rule.test(file))) && !unwanted.some(rule => rule.test(file))
}

const unknownKeys = (object, known, kind = '') => Object.keys(object)
  .filter(key => !known.includes(key))
  .map(key => `unknown ${kind}key "${key}", expected one of ${known.join(', ')}`)

const metricProblems = metric => {
  const problems = unknownKeys(metric, METRIC_KEYS, 'metric ')
  if (Boolean(metric.count) === Boolean(metric.number)) problems.push('a metric has either "count" or "number"')
  if (typeof metric.good !== 'number' || typeof metric.bad !== 'number' || metric.good === metric.bad)
    problems.push('a metric needs two different numbers, "good" and "bad"')
  if (metric.weight !== undefined && (!Number.isFinite(metric.weight) || metric.weight <= 0)) problems.push('"weight" is a number above 0')
  for (const key of ['count', 'number'].filter(name => metric[name])) {
    try {
      const groups = new RegExp(`${metric[key]}|`).exec('').length - 1
      if (key === 'number' && !groups) problems.push('"number" needs a group in brackets around the value')
    } catch (error) {
      problems.push(`"${key}": ${error.message}`)
    }
  }
  return problems
}

const stringsIn = value =>
  typeof value === 'string' ? [value] : value && typeof value === 'object' ? Object.values(value).flatMap(stringsIn) : []

const unfilledIn = config =>
  new Set(stringsIn(config).flatMap(text => text.match(/<<[^<>]+>>/g) ?? []))

const diffOnlyProblems = check => [
  ...(check.run?.includes('{base}') ? [] : ['"diffOnly" needs {base} in "run"']),
  ...(check.run?.includes('{files}') ? ['"diffOnly" cannot use {files}'] : []),
  ...(check.all ? ['"diffOnly" has no "all"'] : []),
  ...(check.lanes?.join() === 'fast' ? [] : ['"diffOnly" needs "lanes": ["fast"]']),
]

const checkProblems = check => {
  const problems = unknownKeys(check, CHECK_KEYS)
  for (const key of ['report', 'perFile', 'diffOnly'])
    if (key in check && typeof check[key] !== 'boolean') problems.push(`"${key}" must be true or false`)
  if (!/^[\w:.-]+$/.test(check.name ?? '')) problems.push('a name is letters, digits, "-", "_", ":" or "."')
  if (!check.run) problems.push('"run" is missing')
  if (check.diffOnly) problems.push(...diffOnlyProblems(check))
  else if (/\{(files|base)\}/.test(check.run ?? '') && !check.all)
    problems.push('"run" depends on the diff, so "all" must hold the command for the whole repo')
  if (/\{(files|base)\}/.test(check.all ?? '')) problems.push('"all" cannot use {files} or {base}')
  for (const lane of check.lanes ?? [])
    if (!LANES.includes(lane)) problems.push(`unknown lane "${lane}", expected ${LANES.join(' or ')}`)
  if (check.lanes && !check.lanes.includes('full') && !check.report && !check.diffOnly)
    problems.push('it can block a change but never runs in the full lane: add "full" to "lanes"')
  return [...problems, ...(check.metric ? metricProblems(check.metric) : [])]
}

export const validate = config => {
  const problems = unknownKeys(config, CONFIG_KEYS)
  if ('credit' in config && typeof config.credit !== 'boolean') problems.push('"credit" must be true or false')
  for (const text of unfilledIn(config)) problems.push(`${text} is still a placeholder: put the project's own value there`)
  if (!config.trunk) problems.push('"trunk" is missing: the branch every change merges into')
  if (!config.checks?.length) problems.push('"checks" is empty')
  if (config.health !== undefined && config.health !== false) {
    const min = config.health?.min
    if (!Number.isFinite(min) || min < 0 || min > 10)
      problems.push('"health" is false or { "min": <number from 0 to 10> }')
    else problems.push(...unknownKeys(config.health, ['min'], 'health '))
  }
  const names = (config.checks ?? []).map(check => check.name)
  for (const name of new Set(names.filter((name, i) => names.indexOf(name) !== i)))
    problems.push(`check "${name}": the name is used twice`)
  for (const check of config.checks ?? [])
    problems.push(...checkProblems(check).map(problem => `check "${check.name}": ${problem}`))
  if (problems.length) throw new ConfigError(problems.join('\n'))
  return config
}

const UNSAFE_NAME = /["'`$\\!%\r\n]|^-/

const commandFor = (check, files, base) =>
  check.run.replaceAll('{base}', base ?? '').replaceAll('{files}', files.map(file => `"${file}"`).join(' '))

export const planCheck = (check, { change, runAll = [] }) => {
  if (check.diffOnly && !change.base)
    return { mode: 'blocked', why: `${change.whole}, and this check judges only a diff: fetch more history` }
  const whole = why => ({ mode: check.diffOnly ? 'diff' : 'all', why, command: check.all ?? commandFor(check, [], change.base) })
  if (change.whole) return whole(change.whole)
  const trigger = [...change.files, ...change.deleted].find(matcher(runAll))
  if (trigger) return whole(`${trigger} changed`)
  const wanted = matcher(check.when ?? ['**'])
  const files = change.files.filter(wanted)
  const deleted = check.perFile ? [] : change.deleted.filter(wanted)
  if (!files.length && !deleted.length) return { mode: 'skip', why: 'no matching change' }
  if (deleted.length) return whole(`${deleted[0]} was deleted`)
  if (check.run.includes('{files}') && files.some(file => UNSAFE_NAME.test(file)))
    return whole('a file name is not safe to pass to a shell')
  const command = commandFor(check, files, change.base)
  if (command.length > MAX_COMMAND) return whole(`${files.length} files do not fit one command line`)
  return { mode: 'diff', why: `${files.length} matching`, command }
}

const readEvent = env => {
  try {
    return JSON.parse(readFileSync(env.GITHUB_EVENT_PATH, 'utf8'))
  } catch {
    return {}
  }
}

const present = ref => {
  const resolve = () => tryGit('rev-parse', '--verify', '--quiet', `${ref}^{commit}`)
  const sha = resolve()
  if (sha || !/^[0-9a-f]{40}$/.test(ref)) return sha
  tryGit('fetch', '--quiet', '--no-tags', '--depth=1', remoteOf(), ref)
  return resolve()
}

const pushedFrom = (env, trunk) => {
  if (env.GITHUB_EVENT_NAME === 'push' && env.GITHUB_REF_NAME === trunk) return readEvent(env).before
  if (env.CI_PIPELINE_SOURCE === 'push' && env.CI_COMMIT_BRANCH === trunk) return env.CI_COMMIT_BEFORE_SHA
}

const findBase = (env, trunk, flag) => {
  if (flag) return present(flag)
  const before = pushedFrom(env, trunk)
  if (before) return present(before)
  const testsMergeCommit =
    env.GITHUB_EVENT_NAME === 'pull_request' ||
    ['merged_result', 'merge_train'].includes(env.CI_MERGE_REQUEST_EVENT_TYPE)
  if (testsMergeCommit && tryGit('rev-list', '--parents', '-n', '1', 'HEAD').split(' ').length === 3)
    return present('HEAD^1')
  const event = readEvent(env)
  const named = event.merge_group?.base_sha ?? event.pull_request?.base?.sha ?? env.CI_MERGE_REQUEST_DIFF_BASE_SHA
  if (named) return present(named)
  return tryGit('merge-base', 'HEAD', `${remoteOf()}/${trunk}`) || tryGit('merge-base', 'HEAD', trunk)
}

export const parseNameStatus = raw => {
  const tokens = raw.split('\0').filter(Boolean)
  const files = []
  const deleted = []
  for (let i = 0; i + 1 < tokens.length; i += 2) (tokens[i] === 'D' ? deleted : files).push(tokens[i + 1])
  return { files, deleted }
}

const readChange = (env, trunk, flag) => {
  const base = findBase(env, trunk, flag)
  const nothing = { base, files: [], deleted: [] }
  if (!base) return { ...nothing, whole: 'no diff base was found' }
  const inCi = Boolean(env.CI)
  const { files, deleted } = parseNameStatus(
    git('diff', '--name-status', '--no-renames', '-z', base, ...(inCi ? ['HEAD'] : [])),
  )
  const untracked = inCi ? [] : git('ls-files', '--others', '--exclude-standard', '-z').split('\0').filter(Boolean)
  if (inCi && !files.length && !deleted.length) return { ...nothing, whole: 'the diff is empty' }
  return { base, files: [...files, ...untracked], deleted }
}

const running = new Set()

const killTree = child => {
  if (process.platform === 'win32') {
    spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true })
    return
  }
  try {
    process.kill(-child.pid, 'SIGKILL')
  } catch {
    child.kill('SIGKILL')
  }
}

const stopChildrenOnExit = () => {
  for (const signal of ['SIGINT', 'SIGTERM'])
    process.once(signal, () => {
      for (const child of running) killTree(child)
      process.exit(130)
    })
}

const execute = (command, timeoutSeconds) =>
  new Promise(resolve => {
    const child = spawn(command, {
      shell: true,
      detached: process.platform !== 'win32',
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    running.add(child)
    let output = ''
    let late = false
    const timer = setTimeout(() => {
      late = true
      killTree(child)
    }, timeoutSeconds * 1000)
    child.stdout.setEncoding('utf8').on('data', chunk => (output += chunk))
    child.stderr.setEncoding('utf8').on('data', chunk => (output += chunk))
    child.on('error', error => (output += `${error.message}\n`))
    child.on('close', code => {
      clearTimeout(timer)
      running.delete(child)
      if (late) output += `\nstopped after ${timeoutSeconds} s\n`
      resolve({ code: late ? 124 : (code ?? 1), output })
    })
  })

const plain = text => text.replace(/\x1b\[[0-9;]*[A-Za-z]/g, '')

export const measure = (metric, { code, output }) => {
  const text = plain(output)
  if (metric.number) {
    const found = new RegExp(metric.number, 'm').exec(text)
    const value = Number(found?.[1] || NaN)
    return Number.isFinite(value) ? value : null
  }
  const rule = new RegExp(metric.count)
  const value = text.split(/\r?\n/).filter(line => rule.test(line)).length
  return value === 0 && code !== 0 ? null : value
}

const clamp = value => Math.min(1, Math.max(0, value))

const scoreOf = ({ value, good, bad }) => (value === null ? 0 : clamp((value - bad) / (good - bad)))

export const scoreHealth = results => {
  if (results.some(result => result.state === 'red' && result.blocking)) return { health: 0, costs: {} }
  const metrics = results.filter(result => result.metric && result.state !== 'skip')
  const total = metrics.reduce((sum, { metric }) => sum + (metric.weight ?? 1), 0)
  const costs = Object.fromEntries(
    metrics.map(({ name, metric }) => [name, (10 * (metric.weight ?? 1) * (1 - scoreOf(metric))) / total]),
  )
  const lost = Object.values(costs).reduce((sum, cost) => sum + cost, 0)
  return { health: Math.round((10 - lost) * 10) / 10, costs }
}

const runCheck = async (check, plan) => {
  const blocking = plan.mode === 'blocked' || !check.report
  if (plan.mode === 'skip') return { name: check.name, state: 'skip', blocking, why: plan.why, seconds: 0 }
  if (plan.mode === 'blocked')
    return { name: check.name, state: 'red', blocking, why: plan.why, mode: plan.mode, command: check.run, seconds: 0, output: plan.why }
  const started = Date.now()
  const { code, output } = await execute(plan.command, check.timeout ?? 1800)
  const metric = check.metric && { ...check.metric, value: measure(check.metric, { code, output }) }
  return {
    name: check.name,
    state: code === 0 ? 'ok' : 'red',
    blocking,
    why: plan.why,
    mode: plan.mode,
    command: plan.command,
    seconds: Math.round((Date.now() - started) / 100) / 10,
    ...(metric && { metric }),
    output,
  }
}

const runPool = async (tasks, size) => {
  const results = []
  const waiting = tasks.map((task, index) => ({ ...task, index }))
  const held = new Set()
  const active = new Set()
  while (waiting.length || active.size) {
    const ready = active.size < size ? waiting.findIndex(({ lock }) => !held.has(lock)) : -1
    if (ready < 0) {
      await Promise.race(active)
      continue
    }
    const [{ work, lock, index }] = waiting.splice(ready, 1)
    if (lock) held.add(lock)
    const job = work().then(result => {
      results[index] = result
      held.delete(lock)
      active.delete(job)
    })
    active.add(job)
  }
  return results
}

const clock = seconds => {
  const whole = Math.round(seconds)
  return whole < 60 ? `${whole} s` : `${Math.floor(whole / 60)} m ${whole % 60} s`
}

const checkDetails = (result, { costs, health }) => {
  const { name, metric, blocking, state, mode, why, seconds } = result
  const failed = state === 'red'
  const score = metric && health !== null ? scoreOf(metric) : undefined
  const warning = failed || metric?.value === null || score < 1
  const icon = failed && blocking ? '🔴' : warning ? '🟡' : '🟢'
  const summary = [`${icon} ${name}`]
  if (blocking) summary.push('required')
  else if (!metric) summary.push('report only')
  if (!metric || (failed && blocking)) summary.push(failed ? 'failed' : 'passed')
  if (metric) {
    const rating = score === undefined ? '' : ` (${(score * 10).toFixed(1)} / 10)`
    summary.push(metric.value === null ? 'no data' : `${metric.value}${rating}`)
    const cost = costs[name]
    if (cost >= 0.05) summary.push(`-${cost.toFixed(1)} pts`)
  }
  const scope = mode === 'all' ? `whole repo (${why})` : why
  const safeScope = scope.replace(/[\r\n]+/g, ' ').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  const details = [safeScope, clock(seconds)]
  if (metric) details.push(`good ${metric.good}`, `bad ${metric.bad}`, `weight ${metric.weight ?? 1}`)
  return [
    `<details><summary>${summary.join(' · ')}</summary>`,
    '',
    details.join(' · '),
    '',
    '</details>',
    '',
  ]
}

const title = ({ lane, health, seconds, passed, minimum }) => {
  const place = `${lane} lane · ${clock(seconds)}`
  if (health === null) return `${passed ? '🟢 Green' : '🔴 Red'} · ${place}`
  const verdict = passed ? '🟢 Passed' : '🔴 Failed'
  const policy = minimum === undefined ? 'advisory' : `minimum ${minimum}`
  return `${verdict} · Health ${health.toFixed(1)} / 10 (${policy}) · ${place}`
}

export const renderMarkdown = report => {
  const { health, results, seconds, budget, red, credit, minimum, passed } = report
  const ran = results.filter(result => result.state !== 'skip')
  const skipped = results.filter(result => result.state === 'skip').map(result => result.name)
  const slowest = [...ran].sort((a, b) => b.seconds - a.seconds)[0]
  const lines = [
    MARKER,
    `### ${title(report)}`,
    '',
    ...(health === 0 && ran.some(result => result.blocking && result.state === 'red')
      ? ['A required check failed, setting Health to zero.', ''] : []),
    ...(!passed && !red.length ? [`Health is below the required minimum of ${minimum}.`, ''] : []),
    ...ran.flatMap(result => checkDetails(result, report)),
  ]
  if (skipped.length) lines.push('', `Skipped, nothing they cover changed: ${skipped.join(', ')}.`)
  if (budget && slowest && seconds > budget)
    lines.push('', `Over the ${clock(budget)} budget. Slowest: ${slowest.name}, ${clock(slowest.seconds)}.`)
  if (credit) lines.push('', `<sub>[setup-ci-health](${HOME})</sub>`)
  return `${lines.join('\n')}\n`
}

const printResult = result => {
  const words = { ok: 'ok  ', red: result.blocking ? 'RED ' : 'note', skip: 'skip' }
  console.log(`${words[result.state]}  ${result.name.padEnd(24)} ${clock(result.seconds).padStart(8)}  ${result.why}`)
}

const pickChecks = (config, lane, only) => {
  const inLane = config.checks.filter(check => (check.lanes ?? LANES).includes(lane))
  const missing = only?.filter(name => !inLane.some(check => check.name === name)) ?? []
  if (missing.length) throw new ConfigError(`no such check in the ${lane} lane: ${missing.join(', ')}`)
  if (!inLane.length) throw new ConfigError(`the ${lane} lane has no checks`)
  return inLane.filter(check => !only || only.includes(check.name))
}

const alreadyGreen = async config => {
  const { GITHUB_EVENT_NAME, CI_PIPELINE_SOURCE } = process.env
  if (![GITHUB_EVENT_NAME, CI_PIPELINE_SOURCE].includes('schedule')) return false
  return recentGreen(git('rev-parse', 'HEAD').trim(), config.fullLane).catch(error => {
    console.log(`cannot tell whether this commit is green, running: ${error.message}`)
    return false
  })
}

const main = async () => {
  const { values } = parseArgs({
    options: {
      lane: { type: 'string', default: 'fast' },
      only: { type: 'string' },
      base: { type: 'string' },
      jobs: { type: 'string' },
      config: { type: 'string', default: join(dirname(fileURLToPath(import.meta.url)), 'lanes.json') },
      reports: { type: 'string', default: 'reports' },
      'skip-if-green': { type: 'boolean' },
      list: { type: 'boolean' },
      help: { type: 'boolean' },
    },
  })
  if (values.help) return console.log(HELP)
  const { lane } = values
  if (!LANES.includes(lane)) throw new ConfigError(`--lane is ${LANES.join(' or ')}`)
  const config = validate(JSON.parse(readFileSync(values.config, 'utf8')))
  const checks = pickChecks(config, lane, values.only?.split(','))
  const change = lane === 'full' ? { whole: 'full lane' } : readChange(process.env, config.trunk, values.base)
  const plans = checks.map(check => planCheck(check, { change, runAll: config.runAll }))
  if (values.list) {
    plans.forEach((plan, i) => console.log(`${plan.mode.padEnd(5)} ${checks[i].name}: ${plan.command ?? plan.why}`))
    return
  }

  if (values['skip-if-green']) {
    if (await alreadyGreen(config)) return
    delete process.env.GITLAB_TOKEN
  }

  stopChildrenOnExit()
  const started = Date.now()
  const size = Number(values.jobs ?? config.jobs ?? Math.max(2, Math.ceil(availableParallelism() / 2)))
  if (!(size >= 1)) throw new ConfigError('"jobs" is a number of checks, 1 or more')
  const tasks = checks.map((check, i) => ({
    lock: plans[i].mode === 'skip' ? undefined : check.lock,
    work: async () => {
      const result = await runCheck(check, plans[i])
      printResult(result)
      return result
    },
  }))
  const results = await runPool(tasks, size)
  const { health, costs } = config.health === false ? { health: null, costs: {} } : scoreHealth(results)
  const seconds = (Date.now() - started) / 1000
  const red = results.filter(result => result.state === 'red' && result.blocking).map(result => result.name)
  for (const result of results.filter(result => result.state === 'red'))
    console.log(`\n== ${result.name}: ${result.command}\n${result.output.trimEnd() || '(no output)'}`)

  const budget = lane === 'fast' ? config.budget : undefined
  const minimum = config.health?.min
  const passed = !red.length && (minimum === undefined || health >= minimum)
  const report = { lane, health, costs, seconds, budget, red, minimum, passed, credit: config.credit === true }
  const markdown = renderMarkdown({ ...report, results })
  mkdirSync(values.reports, { recursive: true })
  writeFileSync(join(values.reports, 'lanes.md'), markdown)
  writeFileSync(
    join(values.reports, 'lanes.json'),
    JSON.stringify({ ...report, results: results.map(({ output, ...rest }) => rest) }, null, 2),
  )
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, markdown)

  console.log(`\n${title(report)}`)
  if (red.length) console.log(`${RED_LINE} ${JSON.stringify(red)}`)
  else if (!passed) console.log(`${LOW_HEALTH} ${health} is under the minimum of ${config.health.min}`)
  if (!passed) process.exitCode = 1
}

if (isEntry(import.meta.url))
  await main().catch(error => {
    const expected = error instanceof ConfigError || error.code?.startsWith('ERR_PARSE_ARGS')
    console.error(expected ? `lanes: ${error.message}` : error)
    process.exitCode = 2
  })
