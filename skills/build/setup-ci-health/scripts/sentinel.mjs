#!/usr/bin/env node
import { execFileSync, spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, isAbsolute, join, relative } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'

import { isEntry, openForge, remoteOf } from './forge.mjs'
import { LOW_HEALTH, matcher, RED_LINE, validate } from './lanes.mjs'

const HELP = `Watches the full lane: reports a red trunk in an issue and, when allowed, has an agent fix it.

node sentinel.mjs [options]

  --inspect           read only, no lane config or issue. Print JSON for one trigger:
                      --branch <ref> --event push|schedule --job <name> [--job ...]
                      --workflow <file or exact pipeline name> (optional on GitLab)
                      [--since <ISO timestamp of last due window>]
  --dry-run           print the decision, change nothing
  --every <minutes>   repeat instead of one round
  --config <file>     lanes.json next to this script by default

Writes to the forge: one issue, its comments, a fix branch with a request, or a push in "push" mode.`

const HERE = dirname(fileURLToPath(import.meta.url))
const MODES = ['notify', 'pr', 'push']
const BRANCH_PREFIX = 'sentinel/'
const LOG_TAIL = 60
const MAX_PATCH = 20_000
const FORGE_TOKENS = ['GITHUB_TOKEN', 'GH_TOKEN', 'GITLAB_TOKEN', 'CI_JOB_TOKEN']
const RUNNER_TOKENS = ['ACTIONS_RUNTIME_TOKEN', 'ACTIONS_ID_TOKEN_REQUEST_TOKEN']
const STEP_FILES = ['GITHUB_ENV', 'GITHUB_PATH', 'GITHUB_OUTPUT', 'GITHUB_STATE']
const ALWAYS_PROTECTED = [
  '.github/**', '.gitlab-ci.yml', '.gitlab/**', '**/CODEOWNERS',
  '**/{test,tests,__tests__,spec,specs,__snapshots__}/**',
  '**/*.{test,spec}.*', '**/*_test.*', '**/test_*.*', '**/*Test.*', '**/*Tests.*', '**/*.snap',
]
const NO_HOOKS = '/dev/null/no-hooks'
const DEFAULTS = {
  mode: 'notify',
  branches: null,
  requiredJobs: [],
  event: null,
  label: 'ci-sentinel',
  setup: '',
  runner: '',
  agent: '',
  brief: '',
  timeoutMinutes: 45,
  maxAttempts: 2,
  maxFiles: 15,
  protected: [],
  title: 'fix: {checks} on {branch}',
  mention: false,
}

const log = line => console.log(`[${new Date().toISOString()}] ${line}`)
const short = sha => sha.slice(0, 8)
const attemptMark = sha => `<!-- sentinel:attempt ${sha} -->`
const seenMark = sha => `<!-- sentinel:seen ${sha} -->`
const issueTitle = (branch, workflow, event, jobs) =>
  `Full lane is red on ${branch} (${workflow}, ${event}${jobs.length ? ', ' + [...jobs].sort().join(', ') : ''})`

export const settingsOf = config => {
  const settings = { ...DEFAULTS, ...config.sentinel }
  const unknown = Object.keys(settings).filter(key => !(key in DEFAULTS))
  if (unknown.length) throw new Error(`unknown sentinel key: ${unknown.join(', ')}. Valid keys: ${Object.keys(DEFAULTS).join(', ')}`)
  if (settings.event !== null && !['push', 'schedule'].includes(settings.event))
    throw new Error('sentinel.event must be push or schedule')
  if (typeof settings.mention !== 'boolean') throw new Error('sentinel.mention must be true or false')
  if (!Array.isArray(settings.requiredJobs) || settings.requiredJobs.some(name => typeof name !== 'string' || !name.trim()))
    throw new Error('sentinel.requiredJobs must list job names')
  if (!Array.isArray(settings.protected) || settings.protected.some(glob =>
    typeof glob !== 'string' || !glob.trim() || glob.startsWith('!')))
    throw new Error('sentinel.protected must list positive path globs')
  if (settings.mode === 'push' && !settings.protected.length)
    throw new Error('push requires sentinel.protected globs for project tests, baselines and check configurations')
  if (!MODES.includes(settings.mode)) throw new Error(`sentinel.mode is ${MODES.join(', ')}`)
  if (settings.mode !== 'notify' && !settings.agent)
    throw new Error('sentinel.agent is missing: the headless agent command, or set mode to "notify"')
  if (!config.fullLane) throw new Error('"fullLane" is missing: the workflow file on GitHub, the pipeline name on GitLab')
  return { ...settings, branches: settings.branches ?? [config.trunk] }
}

export const decide = ({ latest, issue, openFixes, settings }) => {
  if (!latest) return 'idle'
  if (latest.state === 'green') return issue ? 'close' : 'idle'
  const history = issue?.text ?? ''
  if (history.includes(attemptMark(latest.sha))) return 'known'
  if (settings.mode === 'notify') return history.includes(seenMark(latest.sha)) ? 'known' : 'report'
  if (openFixes.length) return 'waiting'
  const attempts = history.split('<!-- sentinel:attempt ').length - 1
  if (attempts >= settings.maxAttempts) return history.includes(seenMark(latest.sha)) ? 'known' : 'report'
  return 'fix'
}

const plain = text => text.replace(/\x1b\[[0-9;]*[A-Za-z]/g, '').replace(/\r/g, '')

export const redChecksIn = text => {
  const found = [...plain(text).matchAll(new RegExp(`${RED_LINE} (\\["[^\\]]*"\\])`, 'g'))].at(-1)
  try {
    return found ? JSON.parse(found[1]) : []
  } catch {
    return []
  }
}

const cleanEnv = () => {
  const tokens = [...FORGE_TOKENS, ...RUNNER_TOKENS]
  const secrets = tokens.map(name => process.env[name]).filter(Boolean)
  const isUnsafe = ([key, value]) =>
    [...tokens, ...STEP_FILES].includes(key) || secrets.some(secret => value.includes(secret))
  return Object.fromEntries(Object.entries(process.env).filter(entry => !isUnsafe(entry)))
}

const git = (args, cwd, env = {}) => {
  try {
    return execFileSync('git', ['-c', 'core.quotePath=false', '-c', `core.hooksPath=${NO_HOOKS}`, ...args], {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      maxBuffer: 256 << 20,
      env: { ...cleanEnv(), ...env },
      windowsHide: true,
    }).trim()
  } catch (error) {
    throw new Error(`git ${args[0]}: ${(error.stderr || error.message).trim().split('\n')[0]}`)
  }
}

const kill = child => {
  try {
    if (process.platform === 'win32')
      execFileSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true })
    else process.kill(-child.pid, 'SIGKILL')
  } catch (error) {
    log(`process ${child.pid} was not stopped: ${error.message.split('\n')[0]}`)
  }
}

const shell = (command, { cwd, env = process.env, minutes }) =>
  new Promise(resolve => {
    const child = spawn(command, {
      cwd,
      env,
      shell: true,
      detached: process.platform !== 'win32',
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let output = ''
    let late = false
    const timer = setTimeout(() => {
      late = true
      kill(child)
    }, minutes * 60_000)
    child.stdout.setEncoding('utf8').on('data', chunk => (output += chunk))
    child.stderr.setEncoding('utf8').on('data', chunk => (output += chunk))
    child.on('error', error => (output += error.message))
    child.on('close', code => {
      clearTimeout(timer)
      resolve({ ok: !late && code === 0, late, output })
    })
  })

const fence = text => `\`\`\`\`text\n${text.replaceAll('````', "''''")}\n\`\`\`\``
const details = (title, text) => `<details><summary>${title}</summary>\n\n${fence(text)}\n\n</details>`
const tail = (text, lines = LOG_TAIL) => plain(text).trimEnd().split('\n').slice(-lines).join('\n')

const investigate = async (forge, latest, runs, config, required) => {
  const jobs = (await forge.jobs(latest)).filter(job =>
    job.state === 'red' && (required.length ? required.includes(job.name) : job.blocking))
  const logs = await Promise.all(jobs.map(job => forge.log(job).catch(error => `log not available: ${error.message}`)))
  let lastGreen
  for (const run of runs.slice(1)) {
    if (!['green', 'red'].includes(run.state)) continue
    const status = required.length ? (await requiredVerdict(forge, run, required)).status : run.state
    if (status === 'green') {
      lastGreen = run
      break
    }
  }
  const suspects = lastGreen ? await forge.mergedBetween(lastGreen.sha, latest.sha).catch(() => []) : []
  return {
    jobs: jobs.map((job, i) => ({ name: job.name, url: job.url, log: logs[i] })),
    checks: [...new Set(logs.flatMap(redChecksIn))].filter(name => config.checks.some(check => check.name === name)),
    lowHealth: logs.some(text => text.includes(LOW_HEALTH)),
    lastGreen,
    suspects,
  }
}

const causeOf = ({ jobs, checks, lowHealth }) => {
  if (!jobs.length) return 'No job is red, so no check failed: a runner was lost or never came. Run the lane again.'
  if (checks.length) return `Red checks: ${checks.join(', ')}.`
  if (lowHealth) return 'No check is red: the health score is under its minimum.'
  return 'No red check is named in the log, so a job broke outside the lane runner.'
}

const reportBody = ({ latest, branch, found, settings }) => {
  const person = author => (author ? ` (${settings.mention ? '@' : ''}${author})` : '')
  return [
    seenMark(latest.sha),
    `The [full lane](${latest.url}) is red on \`${branch}\` at ${short(latest.sha)}.`,
    '',
    causeOf(found),
    '',
    ...found.jobs.map(job => `- [${job.name}](${job.url})`),
    '',
    found.lastGreen
      ? `Merged since the last green run at ${short(found.lastGreen.sha)}:`
      : 'No earlier green run was found, so there is no list of suspects.',
    ...found.suspects.map(item => `- [${item.ref}](${item.url}) ${item.title}${person(item.author)}`),
    '',
    ...found.jobs.map(job => details(`End of the ${job.name} log`, tail(job.log))),
  ].join('\n')
}

const identity = cwd => {
  try {
    if (git(['config', 'user.email'], cwd)) return {}
  } catch {}
  const [name, email] = ['ci-sentinel', 'ci-sentinel@localhost']
  return { GIT_AUTHOR_NAME: name, GIT_AUTHOR_EMAIL: email, GIT_COMMITTER_NAME: name, GIT_COMMITTER_EMAIL: email }
}

const dropTokenFromRemote = root => {
  const name = remoteOf(root)
  const url = git(['remote', 'get-url', name], root)
  const clean = url.replace(/^(https?:\/\/)[^/@]*@/, '$1')
  if (clean !== url) git(['remote', 'set-url', name, clean], root)
}

const watchGitConfig = dir => {
  const file = join(git(['rev-parse', '--path-format=absolute', '--git-common-dir'], dir), 'config')
  const read = () => git(['config', '--list', '--show-origin'], dir)
  const [saved, before] = [readFileSync(file), read()]
  return {
    assertSame: () => {
      if (read() !== before) throw new Error('the git configuration changed while the agent or a check ran, so nothing was published')
    },
    restore: () => {
      if (!readFileSync(file).equals(saved)) writeFileSync(file, saved)
    },
  }
}

const openWorkspace = (root, branch, sha) => {
  const home = join(tmpdir(), 'setup-ci-health', `${short(sha)}-${Date.now().toString(36)}`)
  const dir = join(home, 'work')
  mkdirSync(home, { recursive: true })
  git(['worktree', 'add', '--quiet', '-B', branch, dir, sha], root)
  const close = async (attempts = 6) => {
    try {
      if (existsSync(dir)) rmSync(dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 300 })
      git(['worktree', 'prune'], root)
      git(['branch', '--quiet', '-D', branch], root)
    } catch (error) {
      if (attempts <= 1) throw error
      await sleep(2000)
      await close(attempts - 1)
    }
  }
  return { home, dir, close }
}

const untracked = dir => git(['ls-files', '--others', '--exclude-standard', '-z'], dir).split('\0').filter(Boolean)

const changedPaths = (dir, base, target) =>
  git(['diff', '--no-renames', '--name-only', '-z', base, target], dir).split('\0').filter(Boolean)

const stageFix = (dir, sha, untrackedBefore) => {
  const known = new Set(untrackedBefore)
  const isToolState = file => {
    const [top, ...rest] = file.split('/')
    return top.startsWith('.') && rest.length > 0 && !git(['ls-tree', sha, '--', top], dir)
  }
  const created = untracked(dir).filter(file => !known.has(file))
  const leftovers = created.filter(isToolState)
  const kept = created.filter(file => !leftovers.includes(file))
  git(['add', '--update'], dir)
  if (kept.length) git(['add', '--', ...kept], dir)
  try {
    if (leftovers.length) git(['clean', '-fdq', '--', ...leftovers], dir)
  } catch (error) {
    log(`tool files were left in the worktree: ${error.message}`)
  }
  return changedPaths(dir, sha, '--cached')
}

const slashes = path => path.replaceAll('\\', '/')

const insideRepo = (root, path) => {
  const inside = slashes(relative(root, path))
  return inside.startsWith('..') || isAbsolute(inside) ? null : inside
}

const agentCommand = (agent, prompt) =>
  agent.includes('{prompt}') ? agent.replaceAll('{prompt}', prompt) : `${agent} "${prompt}"`

const fix = async ({ forge, root, configFile, branch, latest, found, settings }) => {
  const stop = (why, extra = '') => ({ fixed: false, text: [why, extra].filter(Boolean).join('\n\n') })
  if (!found.checks.length) return stop(`${causeOf(found)} There is nothing to reproduce, a person has to look.`)
  const fixBranch = `${BRANCH_PREFIX}${short(latest.sha)}`
  const workspace = openWorkspace(root, fixBranch, latest.sha)
  const { home, dir } = workspace
  const [scripts, config] = [HERE, configFile].map(path => insideRepo(root, path) ?? slashes(path))
  const lanes = `${settings.runner || `node "${scripts}/lanes.mjs"`} --config "${config}" --reports "${slashes(join(home, 'reports'))}"`
  const redLane = `${lanes} --lane full --only ${found.checks.join(',')}`
  let gitConfig
  const run = command => shell(command, { cwd: dir, env: cleanEnv(), minutes: settings.timeoutMinutes })
  try {
    if (settings.setup) {
      const setup = await run(settings.setup)
      if (!setup.ok) return stop('The setup command failed, so nothing was tried.', details('Setup output', tail(setup.output)))
    }

    log(`reproducing: ${found.checks.join(', ')}`)
    const before = await run(redLane)
    if (before.ok)
      return stop(
        `The checks passed locally at ${short(latest.sha)}. The cause is unknown. No agent was started. Compare the CI logs and environments before classifying the failure.`,
      )
    const reproduced = new Set(redChecksIn(before.output))
    if (!reproduced.size)
      return stop('The lane runner itself failed here, so the failure was not reproduced.', details('Output', tail(before.output)))
    if (reproduced.size !== found.checks.length || found.checks.some(name => !reproduced.has(name)))
      return stop(
        'The local run failed different checks. No agent was started. Compare the failures before attempting a repair.',
        details('Local output', tail(before.output)),
      )

    const failure = join(home, 'failure.txt')
    writeFileSync(failure, plain(before.output))
    const facts = join(home, 'facts.json')
    const { lastGreen, suspects, checks } = found
    const known = { workdir: slashes(dir), branch, sha: latest.sha, checks, reproduce: redLane, failure, lastGreen: lastGreen?.sha, suspects }
    writeFileSync(facts, JSON.stringify(known, null, 2))
    const paths = [settings.brief, facts].map(slashes)
    const untrackedBefore = untracked(dir)
    gitConfig = watchGitConfig(dir)
    log('starting the agent')
    const agent = await run(agentCommand(settings.agent, `Follow the brief in ${paths[0]}. The facts are in ${paths[1]}.`))
    writeFileSync(join(home, 'agent.log'), agent.output)
    if (agent.late) return stop(`The agent was stopped after ${settings.timeoutMinutes} minutes.`, details('Agent output', tail(agent.output)))

    const files = stageFix(dir, latest.sha, untrackedBefore)
    if (!files.length) return stop('The agent changed nothing.', details('Agent output', tail(agent.output)))
    const patch = (base = latest.sha) => details('The rejected patch', git(['diff', '--cached', base], dir).slice(0, MAX_PATCH))
    const guarded = matcher([...ALWAYS_PROTECTED, `${scripts}/**`, `${dirname(config)}/**`, config, ...settings.protected])
    const checkScope = (paths, base) => {
      const touched = paths.filter(guarded)
      if (touched.length) return stop(`The fix edits files that decide what is checked: ${touched.join(', ')}. A person has to decide.`, patch(base))
      if (paths.length > settings.maxFiles) return stop(`The fix touches ${paths.length} files, more than ${settings.maxFiles}.`, patch(base))
    }
    const blocked = checkScope(files, latest.sha)
    if (blocked) return blocked

    git(['reset', '--soft', latest.sha], dir)
    const title = settings.title.replaceAll('{checks}', found.checks.join(', ')).replaceAll('{branch}', branch)
    git(['commit', '--quiet', '-m', title], dir, identity(dir))
    const verify = async base => {
      for (const command of [redLane, `${lanes} --lane fast --base ${base}`]) {
        const result = await run(command)
        if (!result.ok) return stop(`The fix does not pass \`${command}\`.`, `${details('Output', tail(result.output))}\n\n${patch(base)}`)
      }
      return null
    }
    log('verifying the fix')
    const rejected = await verify(latest.sha)
    if (rejected) return rejected

    const remote = remoteOf(root)
    const withToken = args => {
      gitConfig.assertSame()
      return git(args, dir, forge.pushEnv())
    }
    const push = target => withToken(['push', '--quiet', remote, `HEAD:refs/heads/${target}`])
    if (settings.mode === 'push') {
      withToken(['fetch', '--quiet', remote, branch])
      const head = git(['rev-parse', 'FETCH_HEAD'], dir)
      try {
        if (head !== latest.sha) {
          git(['rebase', '--quiet', head], dir, identity(dir))
          const stale = checkScope(changedPaths(dir, head, 'HEAD'), head) || await verify(head)
          if (stale) return stale
        }
        push(branch)
        return { fixed: true, text: `Fixed on \`${branch}\` in ${short(git(['rev-parse', 'HEAD'], dir))}: ${files.join(', ')}.` }
      } catch {
        log(`${branch} did not take the push, opening a change instead`)
        try {
          git(['rebase', '--abort'], dir)
        } catch {}
      }
    }
    push(fixBranch)
    const body = [
      `The full lane is [red](${latest.url}) on \`${branch}\` at ${short(latest.sha)}: ${found.checks.join(', ')}.`,
      '',
      'Reproduced at that commit, fixed by an agent, then checked with the same red checks and the fast lane.',
      '',
      ...found.suspects.map(item => `- merged since the last green run: [${item.ref}](${item.url}) ${item.title}`),
      '',
      details('What the agent reported', tail(agent.output, 25)),
    ].join('\n')
    const change = await forge.createChange({ branch: fixBranch, base: branch, title, body })
    return { fixed: true, text: `A fix is ready for review: ${change.url}` }
  } finally {
    gitConfig?.restore()
    await workspace.close().catch(error => log(`the worktree ${dir} was not removed: ${error.message.split('\n')[0]}`))
    log(`agent log and facts: ${home}`)
  }
}

const requiredVerdict = async (forge, run, required) => {
  if (!run) return { status: 'missing', missing: required }
  const jobs = await forge.jobs(run)
  const failed = []
  const missing = []
  const pending = []
  for (const name of required) {
    const matches = jobs.filter(job => job.name === name)
    if (matches.some(job => job.state === 'red')) failed.push(name)
    else if (!matches.length || matches.some(job => ['skipped', 'canceled'].includes(job.state))) missing.push(name)
    else if (matches.some(job => job.state !== 'green')) pending.push(name)
  }
  let status = 'green'
  if (failed.length) status = 'red'
  else if (run.state === 'running' || pending.length) status = 'pending'
  else if (!['green', 'red'].includes(run.state) || missing.length) status = 'missing'
  return { status, run, failed, missing, pending }
}

const inspect = async ({ branch, workflow, event, job, since }) => {
  if (!branch || !['push', 'schedule'].includes(event) || !job?.length || job.some(name => !name.trim()))
    throw new Error('--inspect needs --branch, --event push|schedule and at least one --job')
  const forge = openForge()
  if (forge.kind === 'github' && !workflow) throw new Error('--workflow is required on GitHub')
  if (since !== undefined && !Number.isFinite(Date.parse(since))) throw new Error('invalid --since date')
  const runs = await forge.runs({ branch, name: workflow, event })
  const run = runs.find(item => item.event === event && (forge.kind !== 'gitlab' || !workflow || item.workflow === workflow))
  if (since && !(Date.parse(run?.createdAt) >= Date.parse(since)))
    return { status: 'overdue', since, lastRun: run, missing: job }
  return requiredVerdict(forge, run, job)
}

const watchBranch = async ({ forge, root, configFile, branch, config, settings, dryRun }) => {
  const candidates = await forge.runs({ name: config.fullLane, branch, event: settings.event, limit: 30 })
  const eligible = candidates.filter(run => ['push', 'schedule'].includes(run.event)
    && (forge.kind !== 'gitlab' || run.workflow === config.fullLane))
  const event = settings.event ?? eligible[0]?.event
  const runs = eligible.filter(run => run.event === event)
  const latest = runs[0] && { ...runs[0] }
  if (!latest || !['green', 'red'].includes(latest.state))
    return log(`${branch}: no current finished full lane`)
  if (settings.requiredJobs.length) {
    const result = await requiredVerdict(forge, latest, settings.requiredJobs)
    if (result.missing.length || result.pending.length)
      throw new Error(`${branch}: check required jobs before repair or recovery: ${JSON.stringify(result)}`)
    latest.state = result.status
  }
  const title = issueTitle(branch, config.fullLane, event, settings.requiredJobs)
  let issue = await forge.openIssue(settings.label, title)
  const openFixes = latest?.state === 'red' ? await forge.openChanges(BRANCH_PREFIX, branch) : []
  const step = decide({ latest, issue, openFixes, settings })
  log(`${branch}: ${latest ? `${latest.state} at ${short(latest.sha)}` : 'no finished full lane'}, ${step}`)
  if (dryRun || ['idle', 'known', 'waiting'].includes(step)) return
  if (step === 'close') {
    const recovery = settings.requiredJobs.length ? 'Required jobs passed' : 'Green again'
    await forge.commentIssue(issue.id, `${recovery} at ${short(latest.sha)}: ${latest.url}`)
    await forge.closeIssue(issue.id)
    return
  }
  const found = await investigate(forge, latest, runs, config, settings.requiredJobs)
  const body = reportBody({ latest, branch, found, settings })
  if (!issue) issue = await forge.createIssue({ title, body, label: settings.label })
  else if (!issue.text.includes(seenMark(latest.sha))) await forge.commentIssue(issue.id, body)
  log(`${branch}: ${issue.url}`)
  if (step === 'report') return
  await forge.commentIssue(issue.id, `${attemptMark(latest.sha)}\nTrying to fix ${short(latest.sha)}.`)
  const result = await fix({ forge, root, configFile, branch, latest, found, settings }).catch(error => ({
    fixed: false,
    text: `The attempt broke: ${error.message.split('\n')[0]}`,
  }))
  await forge.commentIssue(issue.id, result.text)
  log(`${branch}: ${result.text.split('\n')[0]}`)
}

const main = async () => {
  const { values } = parseArgs({
    options: {
      inspect: { type: 'boolean' },
      branch: { type: 'string' },
      workflow: { type: 'string' },
      event: { type: 'string' },
      job: { type: 'string', multiple: true },
      since: { type: 'string' },
      every: { type: 'string' },
      'dry-run': { type: 'boolean' },
      config: { type: 'string', default: join(HERE, 'lanes.json') },
      help: { type: 'boolean' },
    },
  })
  if (values.help) return console.log(HELP)
  if (values.inspect) return console.log(JSON.stringify(await inspect(values)))
  if (['branch', 'workflow', 'event', 'job', 'since'].some(key => key in values))
    throw new Error('run selectors require --inspect')
  const config = validate(JSON.parse(readFileSync(values.config, 'utf8')))
  const settings = settingsOf(config)
  const configFile = realpathSync(values.config)
  const root = realpathSync(git(['rev-parse', '--show-toplevel'], dirname(configFile)))
  if (settings.mode !== 'notify') {
    settings.brief = settings.brief ? join(root, settings.brief) : join(HERE, 'fixer-brief.md')
    if (!existsSync(settings.brief) || !readFileSync(settings.brief, 'utf8').trim())
      throw new Error(`missing or empty repair brief at ${settings.brief}`)
  }
  const forge = openForge(process.env, root)
  if (process.env.CI && !values['dry-run']) dropTokenFromRemote(root)
  const tick = async () => {
    if (!values['dry-run']) git(['fetch', '--quiet', remoteOf(root), ...settings.branches], root, forge.pushEnv())
    for (const branch of settings.branches)
      await watchBranch({ forge, root, configFile, branch, config, settings, dryRun: values['dry-run'] })
  }
  if (!values.every) return tick()
  const minutes = Number(values.every)
  if (!(minutes > 0)) throw new Error('--every is a number of minutes')
  for (;;) {
    await tick().catch(error => log(`skipped a round: ${error.message.split('\n')[0]}`))
    await sleep(minutes * 60_000)
  }
}

if (isEntry(import.meta.url))
  await main().catch(error => {
    console.error(`sentinel: ${error.message}`)
    process.exitCode = 1
  })
