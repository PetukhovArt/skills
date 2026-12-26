#!/usr/bin/env node
import { execFile, execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { parseArgs } from 'node:util'

import { isEntry, MARKER } from './forge.mjs'

const HELP = `Checks that a lane runner written in another language decides the same as lanes.mjs.

node conformance.mjs --runner "<command>" [--only <text>]

  --runner  executable and arguments, for example "python ci/lanes.py"
            quote a path containing spaces inside the command, or pass it as --arg
  --arg     one literal argument (repeatable), e.g. --runner python --arg "ci tools/lanes.py"
  --only    only the cases whose name contains this text

Each case builds a small git repository in the temp folder and calls the runner there.
Exit code: 0 all cases pass, 1 a case fails, 2 a wrong option.`

const CI_VARIABLES = /^(CI|GITHUB_|GITLAB_|GH_|FORGE)/
const NOTE = 'node tools/note.mjs'
const NOTE_FILE = `import { appendFileSync } from 'node:fs'
const [name, code, ...rest] = process.argv.slice(2)
appendFileSync('ran.log', JSON.stringify({ name, rest }) + '\\n')
console.log('note from ' + name)
process.exitCode = Number(code)
`
const CLAIM_FILE = `import { existsSync, rmSync, writeFileSync } from 'node:fs'
if (existsSync('busy')) process.exit(1)
writeFileSync('busy', '')
setTimeout(() => rmSync('busy'), 300)
`
const HANG = 'node -e "setTimeout(() => {}, 60000)"'

const env = extra => ({
  ...Object.fromEntries(Object.entries(process.env).filter(([key]) => !CI_VARIABLES.test(key))),
  ...extra,
})

const git = (root, ...args) =>
  execFileSync('git', args, { cwd: root, encoding: 'utf8', env: env(), stdio: 'pipe', windowsHide: true }).trim()

const write = (root, files) => {
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, name)), { recursive: true })
    writeFileSync(join(root, name), typeof text === 'string' ? text : JSON.stringify(text, null, 2))
  }
}

const commit = (root, message) => {
  git(root, 'add', '--all')
  git(root, 'commit', '--quiet', '-m', message)
  return git(root, 'rev-parse', 'HEAD')
}

const CHECKS = [
  { name: 'lint', run: `${NOTE} lint 0 {files}`, all: `${NOTE} lint 0 everything`, when: ['src/**/*.{ts,js}'], perFile: true },
  { name: 'tests', run: `${NOTE} tests 0 {files}`, all: `${NOTE} tests 0 everything`, when: ['src/**', '!src/**/*.md'] },
  { name: 'layers', run: `${NOTE} layers 0 {base}`, all: `${NOTE} layers 0 everything`, when: ['src/**'] },
  { name: 'docs', run: `${NOTE} docs 0`, when: ['docs/**'] },
  { name: 'build', run: `${NOTE} build 0`, lanes: ['full'] },
]

const startProject = home => {
  const root = mkdtempSync(join(home, 'case-'))
  git(root, 'init', '--quiet', '--initial-branch=main')
  for (const [key, value] of [['user.name', 'Dev'], ['user.email', 'dev@localhost'], ['core.autocrlf', 'false']])
    git(root, 'config', key, value)
  write(root, {
    '.gitignore': 'reports/\nran.log\nlanes.json\nevent.json\n',
    'tools/note.mjs': NOTE_FILE,
    'lock.json': '1',
    'src/a.ts': '1',
    'src/b.ts': '1',
  })
  commit(root, 'start')
  git(root, 'switch', '--quiet', '-C', 'feature')
  return root
}

const lanes = (place, { checks = CHECKS, config = {}, args = [], extra = {} } = {}) => {
  const { root, runner } = place
  rmSync(join(root, 'ran.log'), { force: true })
  rmSync(join(root, 'reports'), { recursive: true, force: true })
  write(root, { 'lanes.json': { trunk: 'main', runAll: ['lock.json'], health: false, checks, ...config } })
  const [command, ...prefix] = runner
  return new Promise(done =>
    execFile(command, [...prefix, '--config', 'lanes.json', ...args], { cwd: root, env: env(extra), windowsHide: true, timeout: 60_000 }, (error, stdout, stderr) => {
      const read = (file, fallback) => (existsSync(join(root, file)) ? readFileSync(join(root, file), 'utf8') : fallback)
      place.output = stdout + stderr
      const ran = read('ran.log', '').split('\n').filter(Boolean).map(line => JSON.parse(line))
      done({
        code: error ? (error.code ?? 'stopped') : 0,
        output: stdout + stderr,
        ran: Object.fromEntries(ran.map(({ name, rest }) => [name, rest])),
        results: Object.fromEntries(JSON.parse(read('reports/lanes.json', '{"results":[]}')).results.map(item => [item.name, item])),
        report: read('reports/lanes.md', ''),
      })
    }),
  )
}

const expect = (what, actual, wanted) => {
  const [left, right] = [actual, wanted].map(value => JSON.stringify(value))
  if (left !== right) throw new Error(`${what}: expected ${right}, got ${left}`)
}

const names = result => Object.keys(result.ran).sort()

const change = (place, files) => {
  write(place.root, files)
  commit(place.root, 'change')
}

const CASES = {
  'a changed file reaches only the checks that cover it': async place => {
    const base = git(place.root, 'rev-parse', 'main')
    change(place, { 'src/a.ts': '2', 'src/deep/[id] page.ts': '1', 'src/notes.md': '1' })
    const result = await lanes(place)
    expect('exit code', result.code, 0)
    expect('checks that ran', names(result), ['layers', 'lint', 'tests'])
    expect('files of tests', result.ran.tests, ['src/a.ts', 'src/deep/[id] page.ts'])
    expect('base of layers', result.ran.layers, [base])
    expect('state of docs', result.results.docs?.state, 'skip')
    expect('state of tests', result.results.tests?.state, 'ok')
  },
  'a file that is not committed yet counts on a person\'s machine': async place => {
    write(place.root, { 'docs/new.md': '1' })
    expect('checks that ran', names(await lanes(place)), ['docs'])
  },
  'a red check fails the lane and the others still run': async place => {
    change(place, { 'src/a.ts': '2', 'docs/x.md': '1' })
    const [lint, tests, layers, docs] = CHECKS
    const result = await lanes(place, { checks: [{ ...lint, run: `${NOTE} lint 3 {files}` }, tests, layers, docs] })
    expect('exit code', result.code, 1)
    expect('checks that ran', names(result), ['docs', 'layers', 'lint', 'tests'])
    expect('state of lint', result.results.lint?.state, 'red')
    expect('the LANES_RED line', /LANES_RED (\[.*\])/.exec(result.output)?.[1].replaceAll(' ', ''), '["lint"]')
    expect('the output of the red check is printed', result.output.includes('note from lint'), true)
  },
  'a red report check does not fail the lane': async place => {
    change(place, { 'docs/x.md': '1' })
    const result = await lanes(place, { checks: [{ name: 'docs', run: `${NOTE} docs 1`, report: true }] })
    expect('exit code', result.code, 0)
    expect('state of docs', result.results.docs?.state, 'red')
    expect('a LANES_RED line', result.output.includes('LANES_RED'), false)
  },
  'a deleted file runs the whole set, except for a perFile check': async place => {
    rmSync(join(place.root, 'src/b.ts'))
    commit(place.root, 'delete')
    const result = await lanes(place)
    expect('checks that ran', names(result), ['layers', 'tests'])
    expect('arguments of tests', result.ran.tests, ['everything'])
  },
  'a renamed file is a deleted one and a new one': async place => {
    git(place.root, 'mv', 'src/b.ts', 'src/c.ts')
    commit(place.root, 'rename')
    const result = await lanes(place)
    expect('arguments of tests', result.ran.tests, ['everything'])
    expect('files of lint', result.ran.lint, ['src/c.ts'])
  },
  'a runAll file runs every check on the whole repo': async place => {
    change(place, { 'lock.json': '2' })
    const result = await lanes(place)
    expect('checks that ran', names(result), ['docs', 'layers', 'lint', 'tests'])
    expect('arguments of lint', result.ran.lint, ['everything'])
  },
  'a file name the shell would expand never reaches the shell': async place => {
    change(place, { 'src/$(whoami).ts': '1' })
    expect('arguments of tests', (await lanes(place)).ran.tests, ['everything'])
  },
  'a file name with letters outside ASCII arrives unchanged': async place => {
    change(place, { 'src/añadir-ж.ts': '1' })
    expect('files of tests', (await lanes(place)).ran.tests, ['src/añadir-ж.ts'])
  },
  'without a base everything runs, and a diffOnly check is red': async place => {
    git(place.root, 'branch', '--quiet', '-m', 'main', 'elsewhere')
    const only = { name: 'added', run: `${NOTE} added 0 {base}`, diffOnly: true, lanes: ['fast'] }
    const result = await lanes(place, { checks: [...CHECKS, only] })
    expect('checks that ran', names(result), ['docs', 'layers', 'lint', 'tests'])
    expect('arguments of tests', result.ran.tests, ['everything'])
    expect('exit code', result.code, 1)
    expect('state of added', result.results.added?.state, 'red')
  },
  'a diffOnly check gets the base even when everything else widens': async place => {
    const base = git(place.root, 'rev-parse', 'main')
    change(place, { 'lock.json': '2' })
    const only = { name: 'added', run: `${NOTE} added 0 {base}`, diffOnly: true, lanes: ['fast'] }
    expect('arguments of added', (await lanes(place, { checks: [only] })).ran.added, [base])
  },
  'an empty diff in CI runs everything': async place => {
    const result = await lanes(place, { extra: { CI: 'true' } })
    expect('checks that ran', names(result), ['docs', 'layers', 'lint', 'tests'])
  },
  'a base that cannot be found means everything, not nothing': async place => {
    const result = await lanes(place, { args: ['--base', 'f'.repeat(40)] })
    expect('checks that ran', names(result), ['docs', 'layers', 'lint', 'tests'])
  },
  'the base named by the event is used': async place => {
    change(place, { 'src/a.ts': '2' })
    const sha = git(place.root, 'rev-parse', 'HEAD')
    change(place, { 'docs/x.md': '1' })
    write(place.root, { 'event.json': { pull_request: { base: { sha } } } })
    for (const extra of [{ GITHUB_EVENT_PATH: 'event.json' }, { CI_MERGE_REQUEST_DIFF_BASE_SHA: sha }])
      expect(`checks that ran for ${Object.keys(extra)}`, names(await lanes(place, { extra: { CI: 'true', ...extra } })), ['docs'])
  },
  'a deleted runAll file runs every check on the whole repo': async place => {
    rmSync(join(place.root, 'lock.json'))
    commit(place.root, 'delete')
    expect('checks that ran', names(await lanes(place)), ['docs', 'layers', 'lint', 'tests'])
  },
  'a file name that looks like an option never reaches a check': async place => {
    change(place, { '-fix.ts': '1' })
    const checks = [{ name: 'root', run: `${NOTE} root 0 {files}`, all: `${NOTE} root 0 everything`, when: ['*.ts'] }]
    expect('arguments of root', (await lanes(place, { checks })).ran.root, ['everything'])
  },
  'more files than one command line holds run the whole set': async place => {
    const many = Array.from({ length: 1100 }, (_, i) => [`src/${'long-name-'.repeat(10)}${i}.ts`, ''])
    change(place, Object.fromEntries(many))
    expect('arguments of tests', (await lanes(place)).ran.tests, ['everything'])
  },
  'checks with one lock never overlap': async place => {
    write(place.root, { 'tools/claim.mjs': CLAIM_FILE })
    const checks = ['one', 'two', 'three'].map(name => ({ name, run: 'node tools/claim.mjs', lock: 'build' }))
    expect('exit code', (await lanes(place, { checks, args: ['--lane', 'full', '--jobs', '3'] })).code, 0)
  },
  '--list prints the plan and runs nothing': async place => {
    change(place, { 'docs/x.md': '1' })
    const result = await lanes(place, { args: ['--list'] })
    expect('exit code', result.code, 0)
    expect('checks that ran', names(result), [])
    expect('the plan names docs', result.output.includes('docs'), true)
  },
  'a pull request merge commit is compared with its first parent': async place => {
    change(place, { 'docs/x.md': '1' })
    git(place.root, 'switch', '--quiet', '-C', 'moved', 'main')
    change(place, { 'src/b.ts': '2' })
    git(place.root, 'merge', '--quiet', '--no-ff', '-m', 'merge', 'feature')
    for (const extra of [{ GITHUB_EVENT_NAME: 'pull_request' }, { CI_MERGE_REQUEST_EVENT_TYPE: 'merged_result' }])
      expect(`checks that ran for ${Object.keys(extra)}`, names(await lanes(place, { extra: { CI: 'true', ...extra } })), ['docs'])
  },
  'a push to the trunk is compared with the trunk before it': async place => {
    git(place.root, 'switch', '--quiet', 'main')
    const before = git(place.root, 'rev-parse', 'HEAD')
    change(place, { 'src/a.ts': '2' })
    change(place, { 'docs/x.md': '1' })
    write(place.root, { 'event.json': { before } })
    const pushes = [
      { GITHUB_EVENT_NAME: 'push', GITHUB_REF_NAME: 'main', GITHUB_EVENT_PATH: 'event.json' },
      { CI_PIPELINE_SOURCE: 'push', CI_COMMIT_BRANCH: 'main', CI_COMMIT_BEFORE_SHA: before },
    ]
    for (const extra of pushes)
      expect(
        `checks that ran for ${Object.keys(extra)[0]}`,
        names(await lanes(place, { extra: { CI: 'true', ...extra } })),
        ['docs', 'layers', 'lint', 'tests'],
      )
  },
  '--base wins over what was detected': async place => {
    change(place, { 'src/a.ts': '2' })
    change(place, { 'docs/x.md': '1' })
    const base = git(place.root, 'rev-parse', 'HEAD~1')
    expect('checks that ran', names(await lanes(place, { args: ['--base', base] })), ['docs'])
  },
  'the full lane runs every check on the whole repo': async place => {
    const result = await lanes(place, { args: ['--lane', 'full'] })
    expect('checks that ran', names(result), ['build', 'docs', 'layers', 'lint', 'tests'])
    expect('arguments of tests', result.ran.tests, ['everything'])
  },
  '--only repeats the named checks, and an unknown name is an error': async place => {
    const result = await lanes(place, { args: ['--lane', 'full', '--only', 'lint,docs'] })
    expect('checks that ran', names(result), ['docs', 'lint'])
    expect('exit code', (await lanes(place, { args: ['--lane', 'full', '--only', 'nothing'] })).code, 2)
  },
  'a check over its timeout is stopped and red': async place => {
    const result = await lanes(place, { args: ['--lane', 'full'], checks: [{ name: 'slow', run: HANG, timeout: 2 }] })
    expect('exit code', result.code, 1)
    expect('state of slow', result.results.slow?.state, 'red')
  },
  'a config that would check less than it says is refused': async place => {
    const broken = {
      'an unknown key': { ...CHECKS[3], whn: ['docs/**'] },
      'no whole-repo command': { name: 'lint', run: `${NOTE} lint 0 {files}` },
      'an unknown lane': { ...CHECKS[3], lanes: ['fasst', 'full'] },
      'a placeholder': { name: 'lint', run: '<<linter>>' },
      'a blocking check outside the full lane': { name: 'lint', run: `${NOTE} lint 0`, lanes: ['fast'] },
      'a diffOnly check without a base': { name: 'lint', run: `${NOTE} lint 0`, lanes: ['fast'], diffOnly: true },
    }
    for (const [what, check] of Object.entries(broken)) {
      const result = await lanes(place, { checks: [check, CHECKS[2]] })
      expect(`exit code for ${what}`, result.code, 2)
      expect(`checks that ran for ${what}`, names(result), [])
    }
    const wrong = {
      'a name used twice': { checks: [CHECKS[3], CHECKS[3]] },
      'no check in the lane': { checks: [CHECKS[4]] },
      'an unknown top-level key': { config: { runAl: ['lock.json'] } },
      'an unknown option': { args: ['--lnae', 'full'] },
      'an unknown lane on the command line': { args: ['--lane', 'fasst'] },
      'a config file that is not there': { args: ['--config', 'missing.json'] },
    }
    for (const [what, options] of Object.entries(wrong)) {
      const result = await lanes(place, options)
      expect(`exit code for ${what}`, result.code, 2)
      expect(`checks that ran for ${what}`, names(result), [])
    }
  },
  'the report can be posted by forge.mjs': async place => {
    change(place, { 'docs/x.md': '1' })
    const { report } = await lanes(place)
    expect('first line of lanes.md', report.split(/\r?\n/)[0], MARKER)
    expect('lanes.md names the check', report.includes('docs'), true)
  },
}

const main = async () => {
  const { values } = parseArgs({
    options: { runner: { type: 'string' }, arg: { type: 'string', multiple: true }, only: { type: 'string', default: '' }, help: { type: 'boolean' } },
  })
  if (values.help) return console.log(HELP)
  if (!values.runner) throw Object.assign(new Error('--runner is missing'), { usage: true })
  const parts = existsSync(values.runner) ? [values.runner] : [...values.runner.matchAll(/"([^"]*)"|'([^']*)'|([^\s"']+)/g)]
    .map(([, double, single, plain]) => double ?? single ?? plain)
  const runner = [...parts, ...(values.arg ?? [])].map(part => existsSync(part) ? resolve(part) : part)
  const home = mkdtempSync(join(tmpdir(), 'lanes-conformance-'))
  const waiting = Object.entries(CASES).filter(([name]) => name.includes(values.only))
  const total = waiting.length
  let failed = 0
  const worker = async () => {
    for (let next = waiting.shift(); next; next = waiting.shift()) {
      const [name, check] = next
      const place = { root: startProject(home), runner, output: '' }
      const problem = await check(place).catch(error => error)
      if (problem) failed++
      const said = place.output.trimEnd().split('\n').slice(-12).join('\n        ')
      console.log(problem ? `FAIL  ${name}\n      ${problem.message}\n      the runner printed:\n        ${said}` : `ok    ${name}`)
    }
  }
  try {
    await Promise.all(Array.from({ length: 4 }, worker))
  } finally {
    rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 })
  }
  console.log(`\n${total - failed} of ${total} cases pass`)
  if (failed || !total) process.exitCode = 1
}

if (isEntry(import.meta.url))
  await main().catch(error => {
    console.error(`conformance: ${error.message}`)
    process.exitCode = 2
  })
