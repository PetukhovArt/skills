#!/usr/bin/env node
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'

import { isEntry, openForge, originOf } from './forge.mjs'

const HELP = `Checks what the skill can reach before it measures anything. Reads only, changes nothing.

node preflight.mjs

Run it inside the project. Prints one row per thing the skill needs: its state, what is lost without it and
how to get it. Exits 0 when the CI can be measured, 1 when it cannot.
Set FORGE=github or FORGE=gitlab when the host name does not tell which one it is.`

const OLDEST_NODE = 20
const CI_FILES = {
  github: ['.github/workflows'],
  gitlab: ['.gitlab-ci.yml'],
  'another CI': [
    'Jenkinsfile',
    'azure-pipelines.yml',
    'bitbucket-pipelines.yml',
    '.circleci/config.yml',
    '.buildkite',
    '.teamcity',
    '.travis.yml',
    '.drone.yml',
    '.woodpecker.yml',
    '.woodpecker',
    '.gitea/workflows',
    '.forgejo/workflows',
    'appveyor.yml',
  ],
}
const CLI = { github: 'gh', gitlab: 'glab' }
const NO_FORGE = 'the bundled measurement, Health publisher and issue driver; checks can still be timed on this machine'

const git = (...args) => {
  try {
    return execFileSync('git', args, { encoding: 'utf8', stdio: 'pipe' }).trim()
  } catch {
    return null
  }
}

const ok = (what, found) => ({ what, state: 'ok', found })
const problem = (state, what, found, lost, fix) => ({ what, state, found, lost, fix })
const missing = (...rest) => problem('missing', ...rest)
const limited = (...rest) => problem('limited', ...rest)

const nodeRow = () =>
  Number(process.versions.node.split('.')[0]) >= OLDEST_NODE
    ? ok('Node', process.version)
    : missing('Node', process.version, 'the scripts may not run', `install Node ${OLDEST_NODE} or newer`)

const historyRow = () => {
  if (!git('rev-parse', '--verify', 'HEAD'))
    return missing('Git history', 'no commits here', 'everything', 'run this inside the project')
  if (git('rev-parse', '--is-shallow-repository') === 'true')
    return limited('Git history', 'a shallow clone', 'checks cannot follow an old diff', 'git fetch --unshallow')
  return ok('Git history', `${git('rev-list', '--count', 'HEAD')} commits`)
}

const configRow = (root, kind) => {
  const found = Object.entries(CI_FILES).flatMap(([owner, files]) =>
    files.filter(file => existsSync(join(root, file))).map(file => ({ owner, file })),
  )
  const names = found.map(({ file }) => file).join(', ')
  if (!found.length)
    return limited('CI config', 'none found', 'there is no "before" to compare with', 'time the checks on this machine')
  if (kind && !found.some(({ owner }) => owner === kind))
    return limited('CI config', names, `${kind} may not hold the times of these runs`, 'take them from that CI, see "Other forges" in references/platforms.md')
  return ok('CI config', names)
}

const signInFix = (kind, host, error) => {
  const tool = CLI[kind]
  if (/ENOENT/.test(error.message)) return `install ${tool}, then run: ${tool} auth login --hostname ${host}`
  if (/HTTP 404/.test(error.message)) return `sign in with an account that sees this project: ${tool} auth login --hostname ${host}`
  if (/HTTP 40[13]|auth|log ?in|token/i.test(error.message)) return `run: ${tool} auth login --hostname ${host}`
  return `check that ${host} answers from this machine (VPN, proxy)`
}

const short = error => error.message.replace(/\s+/g, ' ').slice(0, 140)

const readRow = async (what, read, lost) => {
  try {
    const found = await read()
    return found ? ok(what, found) : limited(what, 'none yet', lost, 'nothing to fix: the project has none')
  } catch (error) {
    return missing(what, short(error), lost, 'ask for an account or a token that may read them')
  }
}

const logOf = async (forge, runs) => {
  for (const run of runs.filter(({ state }) => ['green', 'red'].includes(state))) {
    const job = (await forge.jobs(run)).find(({ state }) => ['green', 'red'].includes(state))
    if (job) return (await forge.log(job)) && 'readable'
  }
  return null
}

const rightsRows = ({ role, canPush, canAdmin, issues }) => [
  canPush
    ? ok('Push a branch', role)
    : limited('Push a branch', role, 'the pipeline can be planned but not proposed from here', 'ask for the right to push, or work in a fork'),
  canAdmin
    ? ok('Change CI settings', role)
    : limited('Change CI settings', role, 'required checks, protected branches and CI secrets', 'have a maintainer ready for those steps'),
  issues
    ? ok('Issues', 'on')
    : limited('Issues', 'off', 'the bundled issue driver needs issues', 'use an agreed external channel or request issues'),
]

const forgeFix = root => {
  const kind = Object.keys(CLI).find(name => CI_FILES[name].some(file => existsSync(join(root, file))))
  return kind && !process.env.FORGE ? `run again with FORGE=${kind}` : 'see "Other forges" in references/platforms.md'
}

const forgeRows = async root => {
  const origin = originOf(process.cwd())
  if (!origin.host)
    return { rows: [missing('Forge', 'no remote with an address', NO_FORGE, 'git remote add origin <address>')] }
  let forge
  try {
    forge = openForge()
  } catch (error) {
    return { rows: [missing('Forge', short(error), NO_FORGE, forgeFix(root))] }
  }
  const { kind, repo } = forge
  let access
  try {
    access = await forge.access()
  } catch (error) {
    return { kind, rows: [missing('Forge', `${kind}, ${origin.host}: ${short(error)}`, NO_FORGE, signInFix(kind, origin.host, error))] }
  }
  const { trunk } = access
  const listed = forge.runs({ branch: trunk, limit: 20 })
  const [runs, logs, merged] = await Promise.all([
    readRow('CI runs', async () => (await listed)[0] && `the last on ${trunk}: ${(await listed)[0].createdAt.slice(0, 10)}`, 'the measurement'),
    readRow('Job logs', async () => logOf(forge, await listed), 'the split of a slow job into steps, and the causes of red'),
    readRow('Merged changes', async () => (await forge.merged(trunk, 20)).length && 'readable', 'the time a change stays open; pushes to the trunk are measured instead'),
  ])
  const rows = [ok('Forge', `${kind}, ${repo}`), ok('Trunk', trunk), runs, logs, merged, ...rightsRows(access)]
  return { kind, trunk, rows, measurable: runs.state === 'ok' }
}

const cell = text => String(text ?? '').replaceAll('|', '\\|')

const main = async () => {
  if (process.argv.includes('--help')) return console.log(HELP)
  const root = git('rev-parse', '--show-toplevel') ?? process.cwd()
  const { kind, trunk, rows, measurable } = await forgeRows(root)
  const all = [nodeRow(), historyRow(), configRow(root, kind), ...rows]
  console.log('| What | State | Found | Lost without it | How to get it |\n|---|---|---|---|---|')
  for (const row of all) console.log(`| ${[row.what, row.state, row.found, row.lost, row.fix].map(cell).join(' | ')} |`)
  console.log(measurable ? `\nThe CI can be measured: --trunk ${trunk}` : '\nThe CI cannot be measured from here yet.')
  process.exitCode = measurable ? 0 : 1
}

if (isEntry(import.meta.url))
  await main().catch(error => {
    console.error(`preflight: ${error.message}`)
    process.exitCode = 1
  })
