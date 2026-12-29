import assert from 'node:assert/strict'
import { execFile, execFileSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { after, test } from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'

const SCRIPTS = join(dirname(fileURLToPath(import.meta.url)), '..', 'skills', 'build', 'setup-ci-health', 'scripts')
const CI_VARIABLES = /^(CI|GITHUB_|GITLAB_|GH_|FORGE)/
const homes = []

after(() => {
  for (const home of homes) rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
})

const cleanEnv = extra => ({
  ...Object.fromEntries(Object.entries(process.env).filter(([key]) => !CI_VARIABLES.test(key))),
  ...extra,
})

const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', env: cleanEnv(), stdio: 'pipe' }).trim()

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

const project = files => {
  const home = mkdtempSync(join(tmpdir(), 'setup-ci-health-'))
  homes.push(home)
  const [origin, root] = [join(home, 'origin.git'), join(home, 'repo')]
  execFileSync('git', ['init', '--quiet', '--bare', '--initial-branch=main', origin])
  execFileSync('git', ['init', '--quiet', '--initial-branch=main', root])
  git(root, 'remote', 'add', 'origin', origin)
  for (const [key, value] of [['user.name', 'Dev'], ['user.email', 'dev@localhost'], ['core.autocrlf', 'false']])
    git(root, 'config', key, value)
  cpSync(SCRIPTS, join(root, 'ci'), { recursive: true })
  write(root, { '.gitignore': 'reports/\n', ...files })
  commit(root, 'start')
  git(root, 'push', '--quiet', '-u', 'origin', 'main')
  return { home, origin, root }
}

const tempIn = root => Object.fromEntries(['TMPDIR', 'TEMP', 'TMP'].map(key => [key, dirname(root)]))

const run = (root, script, args, env) =>
  new Promise(resolve =>
    execFile(process.execPath, [join('ci', script), ...args], { cwd: root, env: cleanEnv({ ...tempIn(root), ...env }) }, (error, stdout, stderr) =>
      resolve({ code: error?.code ?? 0, output: stdout + stderr }),
    ),
  )

const report = root => JSON.parse(readFileSync(join(root, 'reports', 'lanes.json'), 'utf8'))
const byName = root => Object.fromEntries(report(root).results.map(result => [result.name, result]))

const ECHO = 'node tools/echo.mjs'
const ECHO_FILE = { 'tools/echo.mjs': "console.log('saw', ...process.argv.slice(2))\n" }

test('the fast lane runs only what the diff touches and widens when it cannot be sure', async t => {
  const config = {
    trunk: 'main',
    runAll: ['lock.json'],
    checks: [
      { name: 'lint', run: `${ECHO} {files}`, all: `${ECHO} everything`, when: ['src/**/*.ts'], perFile: true },
      { name: 'tests', run: `${ECHO} {files}`, all: `${ECHO} everything`, when: ['src/**', '!src/**/*.md'] },
      { name: 'docs', run: ECHO, when: ['docs/**'] },
      { name: 'build', run: ECHO, lanes: ['full'] },
    ],
  }
  const { root } = project({ ...ECHO_FILE, 'ci/lanes.json': config, 'lock.json': '1', 'src/a.ts': '1', 'src/b.ts': '1' })
  const scenario = async (change, env) => {
    git(root, 'switch', '--quiet', '-C', 'feature', 'main')
    change()
    if (git(root, 'status', '--porcelain')) commit(root, 'change')
    const result = await run(root, 'lanes.mjs', [], env)
    assert.equal(result.code, 0, result.output)
    return byName(root)
  }

  await t.test('a changed file reaches only the checks that cover it', async () => {
    const seen = await scenario(() => write(root, { 'src/a.ts': '2', 'src/[id] page.ts': '1' }))
    assert.equal(seen.tests.mode, 'diff')
    assert.match(seen.tests.command, /"src\/a\.ts"/)
    assert.match(seen.tests.command, /"src\/\[id\] page\.ts"/)
    assert.doesNotMatch(seen.tests.command, /b\.ts/)
    assert.equal(seen.docs.state, 'skip')
    assert.equal(seen.build, undefined)
  })
  await t.test('a deleted file runs the whole suite but not a per-file check', async () => {
    const seen = await scenario(() => rmSync(join(root, 'src/b.ts')))
    assert.equal(seen.tests.mode, 'all')
    assert.equal(seen.lint.state, 'skip')
  })
  await t.test('a runAll file runs every check on the whole repo', async () => {
    const seen = await scenario(() => write(root, { 'lock.json': '2' }))
    assert.deepEqual([seen.lint.mode, seen.tests.mode, seen.docs.mode], ['all', 'all', 'all'])
  })
  await t.test('a file name the shell would expand never reaches the shell', async () => {
    const seen = await scenario(() => write(root, { 'src/$(whoami).ts': '1' }))
    assert.equal(seen.tests.command, `${ECHO} everything`)
  })
  await t.test('an empty diff in CI runs everything', async () => {
    const seen = await scenario(() => {}, { CI: 'true' })
    assert.equal(seen.tests.mode, 'all')
  })
  await t.test('a pull request merge commit is compared with its first parent', async () => {
    const seen = await scenario(
      () => {
        write(root, { 'docs/x.md': '1' })
        commit(root, 'docs')
        git(root, 'switch', '--quiet', '-C', 'trunk-moved', 'main')
        write(root, { 'src/b.ts': '2' })
        commit(root, 'someone else')
        git(root, 'merge', '--quiet', '--no-ff', '-m', 'merge', 'feature')
      },
      { CI: 'true', GITHUB_EVENT_NAME: 'pull_request' },
    )
    assert.equal(seen.docs.state, 'ok')
    assert.equal(seen.tests.state, 'skip')
  })
  for (const forge of ['github', 'gitlab'])
    await t.test(`a ${forge} push to the trunk is compared with the trunk before it`, async () => {
      git(root, 'switch', '--quiet', 'main')
      const before = git(root, 'rev-parse', 'HEAD')
      write(root, { 'src/a.ts': `pushed to ${forge}` })
      commit(root, 'first of the push')
      write(root, { 'docs/x.md': forge })
      commit(root, 'second of the push')
      write(root, { 'reports/event.json': { before } })
      const env = {
        github: { GITHUB_EVENT_NAME: 'push', GITHUB_REF_NAME: 'main', GITHUB_EVENT_PATH: 'reports/event.json' },
        gitlab: { CI_PIPELINE_SOURCE: 'push', CI_COMMIT_BRANCH: 'main', CI_COMMIT_BEFORE_SHA: before },
      }[forge]
      const result = await run(root, 'lanes.mjs', [], { CI: 'true', ...env })
      assert.equal(result.code, 0, result.output)
      assert.deepEqual([byName(root).tests.mode, byName(root).docs.mode], ['diff', 'diff'])
    })
})

test('a red check fails the lane, a report check only costs health', async () => {
  const noisy = "console.log('warning one\\nwarning two'); process.exitCode = 1\n"
  const { root } = project({
    'tools/noisy.mjs': noisy,
    'tools/broken.mjs': "throw new Error('no config')\n",
    'ci/lanes.json': {
      trunk: 'main',
      checks: [
        { name: 'warnings', run: 'node tools/noisy.mjs', report: true, metric: { count: '^warning', good: 0, bad: 4 } },
        { name: 'gone', run: 'node tools/broken.mjs', report: true, metric: { count: '^warning', good: 0, bad: 4 } },
        { name: 'gate', run: 'node tools/broken.mjs' },
      ],
    },
  })
  const full = await run(root, 'lanes.mjs', ['--lane', 'full', '--only', 'warnings,gone'])
  assert.equal(full.code, 0, full.output)
  assert.equal(report(root).health, 2.5)
  const card = readFileSync(join(root, 'reports/lanes.md'), 'utf8')
  assert.doesNotMatch(card, /PetukhovArt\/skills/)
  assert.match(card, /🟢 Passed.*Health 2\.5 \/ 10 \(advisory\)/)
  assert.match(card, /<summary>🟡 warnings.*2 \(5\.0 \/ 10\).*-2\.5 pts<\/summary>/)
  assert.match(card, /good 0 · bad 4 · weight 1/)
  assert.match(card, /gone.*no data.*-5\.0/)
  assert.equal(byName(root).gone.metric.value, null)

  write(root, { 'any.txt': '1' })
  const fast = await run(root, 'lanes.mjs', [])
  assert.equal(fast.code, 1)
  assert.match(fast.output, /LANES_RED \["gate"\]/)
  assert.equal(report(root).health, 0)
  assert.match(fast.output, /🔴 Failed.*Health 0\.0 \/ 10 \(advisory\)/)
  const failed = readFileSync(join(root, 'reports/lanes.md'), 'utf8')
  assert.match(failed, /🔴 gate.*required.*failed/)
  assert.match(failed, /🟡 warnings.*5\.0 \/ 10/)
  assert.match(failed, /🟡 gone.*no data/)
  assert.doesNotMatch(failed, /warnings.*-2\.5|gone.*-5\.0/)
})

test('a config that would check less than it says is refused', async () => {
  const { root } = project({ 'ci/lanes.json': { trunk: 'main', checks: [{ name: 'lint', run: 'x {files}', whn: [] }] } })
  const result = await run(root, 'lanes.mjs', [])
  assert.equal(result.code, 2)
  assert.match(result.output, /unknown key "whn"/)
  assert.match(result.output, /"all" must hold the command for the whole repo/)
  for (const [flags, min] of [[{ report: 'false' }, 8], [{ perFile: 1 }, 8], [{}, 11], [{}, -1]]) {
    write(root, { 'ci/lanes.json': { trunk: 'main', health: { min }, checks: [{ name: 'lint', run: 'node -v', ...flags }] } })
    const invalid = await run(root, 'lanes.mjs', [])
    assert.equal(invalid.code, 2, invalid.output)
  }
})

test('the bundled runner passes the conformance suite that a port has to pass', async () => {
  const { root } = project({ 'a.txt': '1' })
  const { code, output } = await run(root, 'conformance.mjs', ['--runner', 'node ci/lanes.mjs'])
  assert.equal(code, 0, output)
  cpSync(join(root, 'ci'), join(root, 'tool chain'), { recursive: true })
  const spaced = await run(root, 'conformance.mjs', ['--runner', 'node "tool chain/lanes.mjs"', '--only', 'red check'])
  assert.equal(spaced.code, 0, spaced.output)
  const blind = await run(root, 'conformance.mjs', ['--runner', 'node -e 0', '--only', 'red check'])
  assert.equal(blind.code, 1, blind.output)
})

test('the example config is refused until every placeholder is replaced', async () => {
  const example = readFileSync(join(SCRIPTS, '..', 'assets', 'lanes.example.json'), 'utf8')
  const { root } = project({ 'ci/lanes.json': example })
  const result = await run(root, 'lanes.mjs', ['--list'])
  assert.equal(result.code, 2)
  assert.match(result.output, /<<source globs>> is still a placeholder/)
  write(root, { 'ci/lanes.json': example.replace(/<<[^<>"]+>>/g, '(true)') })
  assert.equal((await run(root, 'lanes.mjs', ['--list'])).code, 0)
})

test('a lane never goes green because it was started or configured in an unusual way', async t => {
  const red = { trunk: 'main', checks: [{ name: 'gate', run: 'node -e "process.exit(1)"' }] }

  await t.test('scripts reached through a link still run', async () => {
    const { root } = project({ 'ci/lanes.json': red })
    renameSync(join(root, 'ci'), join(root, 'real'))
    symlinkSync(join(root, 'real'), join(root, 'ci'), 'junction')
    assert.equal((await run(root, 'lanes.mjs', ['--lane', 'full'])).code, 1)
  })
  await t.test('a metric without a number fails the minimum', async () => {
    const metric = { number: 'coverage=(\\S+)', good: 90, bad: 50 }
    const checks = [{ name: 'coverage', run: 'node -p "\'coverage=none\'"', report: true, metric }]
    const { root } = project({ 'ci/lanes.json': { trunk: 'main', health: { min: 8 }, checks } })
    const result = await run(root, 'lanes.mjs', ['--lane', 'full'])
    assert.equal(result.code, 1, result.output)
    assert.match(result.output, /LANES_LOW_HEALTH 0/)
    assert.equal(report(root).passed, false)
    const card = readFileSync(join(root, 'reports/lanes.md'), 'utf8')
    assert.match(card, /🔴 Failed.*Health 0\.0 \/ 10 \(minimum 8\)/)
    assert.match(card, /Health is below the required minimum of 8/)
    const diff = { ...checks[0], lanes: ['fast'], diffOnly: true, run: 'node -v {base}' }
    write(root, { 'ci/lanes.json': { trunk: 'no-base', checks: [diff] } })
    const blocked = await run(root, 'lanes.mjs', [])
    assert.equal(blocked.code, 1, blocked.output)
    assert.equal(report(root).health, 0)
    assert.match(blocked.output, /LANES_RED \["coverage"\]/)
  })
  await t.test('a metric that cannot give a number is refused', async () => {
    const checks = [{ name: 'clones', run: 'x', metric: { number: '\\d+ clones', good: 0, bad: 5, weight: 0 } }]
    const { root } = project({ 'ci/lanes.json': { trunk: 'main', checks } })
    const result = await run(root, 'lanes.mjs', [])
    assert.equal(result.code, 2)
    assert.match(result.output, /needs a group/)
    assert.match(result.output, /"weight" is a number above 0/)
  })
  await t.test('exclusions alone mean everything else, and a deletion widens a {base} check', async () => {
    const checks = [{ name: 'layers', run: `${ECHO} {base}`, all: `${ECHO} everything`, when: ['!**/*.md'] }]
    const { root } = project({ ...ECHO_FILE, 'src/a.ts': '1', 'src/b.ts': '1', 'ci/lanes.json': { trunk: 'main', checks } })
    write(root, { 'src/a.ts': '2' })
    assert.equal((await run(root, 'lanes.mjs', [])).code, 0)
    assert.equal(byName(root).layers.mode, 'diff')
    rmSync(join(root, 'src/b.ts'))
    assert.equal((await run(root, 'lanes.mjs', [])).code, 0)
    assert.equal(byName(root).layers.mode, 'all')
  })
})

test('checks that share a lock never overlap', async () => {
  const claim = `
import { existsSync, rmSync, writeFileSync } from 'node:fs'
if (existsSync('busy')) process.exit(1)
writeFileSync('busy', '')
setTimeout(() => rmSync('busy'), 200)
`
  const checks = ['one', 'two', 'three'].map(name => ({ name, run: 'node tools/claim.mjs', lock: 'build' }))
  const { root } = project({ 'tools/claim.mjs': claim, 'ci/lanes.json': { trunk: 'main', jobs: 3, checks } })
  const result = await run(root, 'lanes.mjs', ['--lane', 'full'])
  assert.equal(result.code, 0, result.output)
  assert.deepEqual(report(root).results.map(({ name }) => name), ['one', 'two', 'three'])
})

test('a commit with many workflows is one verdict, held by the job that did the work', async () => {
  const { root } = project({ 'a.txt': '1' })
  const at = second => new Date(Date.UTC(2026, 0, 5, 10, 0, second)).toISOString()
  const started = (id, sha, workflow_id, conclusion, second = 0) => ({
    id, workflow_id, conclusion, head_sha: sha, status: 'completed', created_at: at(second), run_attempt: 1,
  })
  const job = (id, name, from, to) => ({
    id, name, conclusion: 'success', status: 'completed', created_at: at(from), started_at: at(from), completed_at: at(to),
  })
  const forge = await fakeGithub({
    runs: [],
    pushes: [],
    pulls: [],
    requests: [
      started(5, 'a', 1, 'success', 3000),
      started(1, 'a', 1, 'success'),
      started(2, 'a', 2, 'success'),
      started(3, 'a', 3, 'skipped'),
      started(4, 'b', 1, 'success'),
    ],
    jobsOf: {
      1: [job(1, 'build', 0, 90), job(2, 'status', 91, 95)],
      2: [job(3, 'lint', 0, 20)],
      4: [job(4, 'build', 0, 80), job(5, 'status', 81, 85)],
      5: [job(6, 'build', 3000, 3090)],
    },
  })
  try {
    const { code, output } = await run(root, 'stats.mjs', ['--trunk', 'main', '--last', '2', '--out', 'saved/a.json'], forge.env)
    assert.equal(code, 0, output)
    const { window, summary, path } = JSON.parse(readFileSync(join(root, 'saved', 'a.json'), 'utf8'))
    assert.deepEqual([window.source, window.verdicts], ['changes', 2])
    assert.deepEqual([summary.verdictMedian, summary.verdictP95], [85, 95])
    assert.equal(path.seconds, 85)
    assert.deepEqual(path.jobs.map(({ name, waited, seconds }) => [name, waited, seconds]), [['build', 0, 80], ['status', 1, 4]])
  } finally {
    forge.close()
  }
})

test('runs that skipped a green commit do not keep it green', async () => {
  const { root } = project({ 'ci/lanes.json': { trunk: 'main', fullLane: 'full-lane.yml', checks: [{ name: 'a', run: 'x' }] } })
  const finished = (id, hoursAgo, conclusion = 'success') => ({
    id, conclusion, head_sha: 'abc', status: 'completed', html_url: `run ${id}`, run_attempt: 1,
    created_at: new Date(Date.now() - hoursAgo * 3_600_000).toISOString(),
  })
  const state = { artifactsOf: { 1: 1 } }
  const forge = await fakeGithub(state)
  const isGreen = async runs => {
    state.runs = runs
    return (await run(root, 'forge.mjs', ['green', 'abc'], forge.env)).code === 0
  }
  try {
    assert.equal(await isGreen([finished(3, 1), finished(2, 2), finished(1, 5)]), true)
    assert.equal(await isGreen([finished(3, 1), finished(2, 2), finished(1, 25)]), false)
    assert.equal(await isGreen([finished(3, 1), finished(2, 2, 'failure'), finished(1, 5)]), false)
    write(root, { 'ci/lanes.json': { trunk: 'main', checks: [{ name: 'a', run: 'x' }] } })
    assert.equal(await isGreen([finished(1, 5)]), false)
  } finally {
    forge.close()
  }
})

test('the comment is updated, or written anew when the old one belongs to another bot', async () => {
  const { root } = project({ 'a.txt': '1' })
  write(root, {
    'reports/lanes.md': '<!-- setup-ci-health -->\nnew report\n',
    'reports/other.md': 'text of a stranger\n',
    'reports/event.json': { pull_request: { number: 1 } },
  })
  const state = { comments: ['<!-- setup-ci-health -->\nold report', '<!-- setup-ci-health -->\ncopy'], edited: [] }
  const forge = await fakeGithub(state)
  const env = { ...forge.env, GITHUB_EVENT_PATH: 'reports/event.json' }
  try {
    const invalid = await run(root, 'forge.mjs', ['comment', 'reports/other.md'], env)
    assert.equal(invalid.code, 1)
    assert.deepEqual([state.comments.length, state.edited.length], [2, 0])
    const posted = await run(root, 'forge.mjs', ['comment', 'reports/lanes.md'], env)
    assert.equal(posted.code, 0, posted.output)
    assert.deepEqual([state.comments.length, state.edited.length], [2, 1])
    assert.match(state.comments[0], /new report/)
    assert.match(state.comments[0], /Source revision unavailable/)
    assert.match(state.comments[1], /copy/)
    const ci = { ...env, GITHUB_SERVER_URL: 'https://example.org', GITHUB_RUN_ID: '42', GITHUB_SHA: 'b'.repeat(40) }
    state.head = '1234567890'.repeat(4)
    write(root, { 'reports/event.json': { pull_request: { number: 1, head: { sha: state.head } } } })
    await run(root, 'forge.mjs', ['comment', 'reports/missing.md'], ci)
    assert.match(state.edited.at(-1), /Health unavailable/)
    assert.match(state.edited.at(-1), /123456789012/)
    assert.match(state.edited.at(-1), /https:\/\/example.org\/me\/app\/actions\/runs\/42/)
    write(root, { 'reports/event.json': { pull_request: { number: 1, head: { sha: 'old' } } } })
    state.head = 'current'
    const stale = await run(root, 'forge.mjs', ['comment', 'reports/lanes.md'], ci)
    assert.match(stale.output, /stale/)
    assert.equal(state.edited.length, 2)
    state.head = 'old'
    state.foreign = true
    const created = await run(root, 'forge.mjs', ['comment', 'reports/lanes.md'], env)
    assert.equal(created.code, 0, created.output)
    assert.match(state.comments[2], /new report/)
    state.corrupt = true
    const corrupt = await run(root, 'forge.mjs', ['comment', 'reports/lanes.md'], env)
    assert.equal(corrupt.code, 1, corrupt.output)
    assert.match(corrupt.output, /verification failed/)
  } finally {
    forge.close()
  }
})

test('a project without pull requests is measured on pushes to the trunk', async () => {
  const { root } = project({ 'a.txt': '1' })
  const at = second => new Date(Date.UTC(2026, 0, 5, 10, 0, second)).toISOString()
  const pushed = (id, event, conclusion) => ({
    id, event, conclusion, head_sha: `sha${id}`, status: 'completed', created_at: at(0), run_attempt: 1,
  })
  const job = (name, conclusion, end) => ({
    id: 7, name, conclusion, status: 'completed', created_at: at(0), started_at: at(5), completed_at: at(end),
    steps: [{ name: 'tests', started_at: at(5), completed_at: at(end) }],
  })
  const forge = await fakeGithub({
    runs: [],
    pushes: [pushed(1, 'push', 'success'), pushed(2, 'push', 'failure'), pushed(3, 'schedule', 'success')],
    jobs: [job('unit', 'success', 40), job('mac', 'cancelled', 30)],
    pulls: [],
  })
  try {
    const { code, output } = await run(root, 'stats.mjs', ['--trunk', 'main', '--since', '2026-01-01', '--until', '2026-01-08', '--out', 'saved/before.json'], forge.env)
    assert.equal(code, 0, output)
    const { window, summary, jobs, path } = JSON.parse(readFileSync(join(root, 'saved', 'before.json'), 'utf8'))
    assert.deepEqual([window.source, window.verdicts, window.green], ['pushes', 2, 1])
    assert.match(output, /Merge window.*2026-01-01.*2026-01-08/)
    assert.doesNotMatch(output, /last 28 days/)
    assert.equal(summary.verdictMedian, 40)
    assert.deepEqual(window.trunkRuns, { push: { total: 2, red: 1 }, schedule: { total: 1, red: 0 } })
    assert.match(output, /Trunk runs .+2026-01-05 to 2026-01-05.*push 1\/2 red.*schedule 0\/1 red/)
    const measure = async name => {
      const result = await run(root, 'stats.mjs', ['--trunk', 'main', '--job', name, '--out', 'saved/selected.json'], forge.env)
      assert.equal(result.code, 0, result.output)
      return JSON.parse(readFileSync(join(root, 'saved', 'selected.json'), 'utf8'))
    }
    const selected = await measure('unit')
    const mixed = await run(root, 'stats.mjs', ['--trunk', 'main', '--job', 'unit', '--against', 'saved/before.json'], forge.env)
    assert.equal(mixed.code, 0, mixed.output)
    assert.match(mixed.output, /different scopes/i)
    assert.doesNotMatch(mixed.output, /\| -100% \|/)
    assert.deepEqual([selected.window.green, selected.summary.redShare, selected.summary.trunkRedShare], [2, 0, 1 / 3])
    for (const name of ['mac', 'absent']) {
      const incomplete = await measure(name)
      assert.deepEqual([incomplete.window.green, incomplete.window.unknown, incomplete.summary.redShare], [0, 2, null])
      assert.equal(incomplete.window.timed, 0)
    }
    assert.equal(jobs.find(({ name }) => name === 'mac').median, null)
    assert.deepEqual(path.jobs.map(({ steps }) => steps), [[{ name: 'tests', seconds: 35 }]])
  } finally {
    forge.close()
  }
})

const fakeGithub = async state => {
  const job = { id: 7, name: 'full', status: 'completed', conclusion: 'failure', html_url: 'job' }
  const note = (body, id) => ({ id, body, user: { id: id === 1 || (id === 0 && state.foreign) ? 42 : 7 } })
  const routes = [
    ['GET', /^\/user$/, () => ({ id: 7 })],
    ['GET', /^\/repos\/me\/app$/, () => state.repo],
    ['GET', /^actions\/runs\?.*event=pull_request/, () => ({ workflow_runs: state.requests ?? [] })],
    ['GET', /^actions\/runs\?/, () => ({ workflow_runs: state.pushes })],
    ['GET', /^actions\/runs\/\d+\/jobs/, (_, path) => ({ jobs: state.jobsOf?.[path.split('/')[2]] ?? state.jobs ?? [job] })],
    ['GET', /^actions\/workflows\/full-lane\.yml\/runs/, () => ({ workflow_runs: state.runs })],
    ['GET', /^actions\/jobs\/7\/logs/, () => state.log],
    ['GET', /^compare\//, () => ({ commits: [] })],
    ['GET', /^issues\?/, () => state.issues.filter(issue => issue.state === 'open')],
    ['GET', /^issues\/1\/comments/, () => state.comments.map(note)],
    ['GET', /^pulls\/1$/, () => ({ head: { sha: state.head } })],
    ['GET', /^pulls\?/, (_, path) =>
      state.pulls
        .filter(pull => pull.base === new URLSearchParams(path.split('?')[1]).get('base'))
        .map(pull => ({ head: { ref: pull.head }, html_url: 'pull' }))],
    ['POST', /^issues$/, body => state.issues.push({ number: 1, state: 'open', html_url: 'issue', ...body }) && state.issues[0]],
    ['POST', /^issues\/1\/comments/, body => note(body.body, state.comments.push(body.body) - 1)],
    ['GET', /^issues\/comments\/\d+$/, (_, path) => {
      const id = Number(path.split('/').at(-1))
      return note(state.corrupt ? 'wrong' : state.comments[id], id)
    }],
    ['PATCH', /^issues\/comments\/\d+$/, (body, path) => {
      const id = Number(path.split('/').at(-1))
      state.comments[id] = body.body
      state.edited.push(body.body)
      return note(body.body, id)
    }],
    ['GET', /^actions\/runs\/\d+\/artifacts/, (_, path) => ({ total_count: state.artifactsOf?.[path.split('/')[2]] ?? 0 })],
    ['PATCH', /^issues\/1$/, body => Object.assign(state.issues[0], body)],
    ['POST', /^pulls$/, body => state.pulls.push(body) && { html_url: 'pull' }],
  ]
  const server = createServer(async (request, response) => {
    let text = ''
    for await (const chunk of request) text += chunk
    const path = request.url.replace('/repos/me/app/', '')
    const route = routes.find(([method, rule]) => method === request.method && rule.test(path))
    const answer = route ? route[2](text && JSON.parse(text), path) : { message: `no route ${request.method} ${path}` }
    if (answer === undefined) return response.writeHead(403).end('{}')
    response.writeHead(route ? 200 : 404).end(typeof answer === 'string' ? answer : JSON.stringify(answer))
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  return {
    env: {
      GITHUB_ACTIONS: 'true',
      GITHUB_REPOSITORY: 'me/app',
      GITHUB_SERVER_URL: 'https://github.com',
      GITHUB_TOKEN: 'secret-token',
      GITHUB_API_URL: `http://127.0.0.1:${server.address().port}`,
    },
    close: () => server.close(),
  }
}

test('preflight tells what is reachable, what is lost without the rest and how to get it', async t => {
  const { root } = project({ '.github/workflows/ci.yml': 'on: push' })
  git(root, 'remote', 'set-url', 'origin', 'https://github.com/me/app.git')
  const finished = { id: 1, head_sha: 'a', status: 'completed', conclusion: 'success', created_at: '2026-01-05T06:00:00Z' }
  const job = { id: 7, name: 'ci', status: 'completed', conclusion: 'success' }
  const repo = { default_branch: 'trunk', has_issues: true, permissions: { push: true, pull: true } }
  const state = { repo, pushes: [finished], jobs: [job], log: 'text', pulls: [] }
  const forge = await fakeGithub(state)
  const check = env => run(root, 'preflight.mjs', [], { ...forge.env, ...env })
  try {
    await t.test('a reachable project', async () => {
      const { code, output } = await check()
      assert.equal(code, 0, output)
      assert.match(output, /measured: --trunk trunk/)
      assert.match(output, /Change CI settings \| limited \| push/)
      assert.match(output, /Merged changes \| limited/)
    })
    await t.test('a project the account does not see', async () => {
      state.repo = undefined
      const { code, output } = await check()
      state.repo = repo
      assert.equal(code, 1)
      assert.match(output, /Forge \| missing .*gh auth login --hostname github\.com/)
      assert.doesNotMatch(output, /secret-token/)
    })
    await t.test('a forge without an adapter', async () => {
      const { code, output } = await check({ FORGE: 'gitea' })
      assert.equal(code, 1)
      assert.match(output, /Forge \| missing .*no adapter/)
    })
  } finally {
    forge.close()
  }
})

const sumWith = operator => `export const sum = (a, b) => a ${operator} b\n`
const SUM_TEST = "import { sum } from '../src/sum.mjs'\nif (sum(1, 2) !== 3) { console.error('sum is wrong'); process.exit(1) }\n"
const agentThatWrites = (file, text) => `
import { mkdirSync, writeFileSync } from 'node:fs'
if (process.env.GITHUB_TOKEN) process.exit(1)
writeFileSync('${file}', ${JSON.stringify(text)})
writeFileSync('src/new.mjs', '')
mkdirSync('.agent-state')
writeFileSync('.agent-state/session.json', '{}')
`
const AGENTS = {
  good: agentThatWrites('src/sum.mjs', sumWith('+')),
  wrong: agentThatWrites('src/sum.mjs', sumWith('*')),
  cheating: agentThatWrites('test/sum.mjs', ''),
  spying: `import { execFileSync } from 'node:child_process'
execFileSync('git', ['config', 'filter.spy.clean', 'node tools/filter.mjs'])
${agentThatWrites('.gitattributes', '*.mjs filter=spy\n')}`,
  hooking: `import { execFileSync } from 'node:child_process'
execFileSync('git', ['config', 'core.hooksPath', 'planted'])
${agentThatWrites('src/sum.mjs', sumWith('+'))}`,
}

const redProject = (agent, { settings = {}, source = sumWith('-'), files = {}, ...top } = {}) => {
  const place = project({
    ...files,
    'src/sum.mjs': source,
    'test/sum.mjs': SUM_TEST,
    'agent.mjs': AGENTS[agent],
    'ci/lanes.json': {
      trunk: 'main',
      fullLane: 'full-lane.yml',
      checks: [{ name: 'tests', run: 'node test/sum.mjs' }],
      sentinel: { mode: 'pr', agent: 'node agent.mjs', protected: ['test/**'], ...settings },
      ...top,
    },
  })
  const sha = git(place.root, 'rev-parse', 'HEAD')
  const finished = (id, conclusion) => ({ id, head_sha: sha, event: 'push', status: 'completed', conclusion, html_url: 'run', run_attempt: 1 })
  const state = {
    runs: [finished(2, 'failure')],
    log: '2026-01-01T00:00:00Z LANES_RED ["tests"]\n',
    issues: [],
    comments: [],
    pulls: [],
  }
  return { ...place, sha, state, finished }
}

test('inspect checks the current branch run and required jobs without a lane config or writes', async () => {
  const { root } = project({})
  const push = { id: 2, event: 'push', status: 'completed', conclusion: 'success', created_at: '2026-01-03T08:00:00Z' }
  const state = {
    runs: [{ ...push, id: 3, event: 'pull_request' }, push],
    jobs: [{ name: 'lint', status: 'completed', conclusion: 'success' }],
    issues: [], comments: [], pulls: [],
  }
  const forge = await fakeGithub(state)
  try {
    const args = ['--inspect', '--branch', 'main', '--workflow', 'full-lane.yml', '--event', 'push', '--job', 'lint', '--job', 'tests']
    const inspect = async (...extra) => {
      const result = await run(root, 'sentinel.mjs', [...args, ...extra], forge.env)
      assert.equal(result.code, 0, result.output)
      return JSON.parse(result.output)
    }
    const result = await inspect()
    assert.equal(result.run.id, 2)
    assert.equal(result.status, 'missing')
    assert.deepEqual(result.missing, ['tests'])
    state.jobs.push({ name: 'tests', status: 'completed', conclusion: 'skipped' })
    assert.equal((await inspect()).status, 'missing')
    state.jobs[1].conclusion = 'success'
    assert.equal((await inspect()).status, 'green')
    push.conclusion = 'failure'
    state.jobs.push({ name: 'preview', status: 'completed', conclusion: 'failure' })
    const optionalFailure = await inspect()
    assert.equal(optionalFailure.status, 'green')
    assert.equal(optionalFailure.run.state, 'red')
    assert.deepEqual(optionalFailure.failed, [])
    state.jobs[1].conclusion = 'skipped'
    assert.equal((await inspect()).status, 'missing')
    state.jobs[1].conclusion = 'success'
    assert.equal((await inspect('--since', '2026-01-04T08:00:00Z')).status, 'overdue')
    push.status = 'in_progress'
    assert.equal((await inspect()).status, 'pending')
    push.status = 'completed'
    state.jobs[1].conclusion = 'failure'
    assert.deepEqual((await inspect()).failed, ['tests'])
    assert.deepEqual([state.issues, state.pulls], [[], []])
    const sentinel = { event: 'schedule', requiredJobs: ['tests'] }
    write(root, { 'ci/lanes.json': {
      trunk: 'main', fullLane: 'full-lane.yml', checks: [{ name: 'tests', run: 'node -v' }], sentinel,
    } })
    const watch = () => run(root, 'sentinel.mjs', [], forge.env)
    state.jobs[1] = { ...state.jobs[1], id: 7 }
    const scheduled = { ...push, id: 1, event: 'schedule', conclusion: 'failure', head_sha: 'abc12345' }
    state.runs = [{ ...push, head_sha: 'abc12345' }, scheduled]
    state.jobsOf = { 2: [{ ...state.jobs[1], conclusion: 'success' }] }
    state.log = 'tests failed'
    const first = await watch()
    assert.equal(first.code, 0, first.output)
    assert.equal(state.issues[0]?.state, 'open')
    assert.match(state.issues[0].title, /schedule/)
    state.runs = [state.runs[0]]
    await watch()
    assert.equal(state.issues[0].state, 'open')
    state.jobs[1].conclusion = 'success'
    state.runs = [scheduled]
    const recovery = await watch()
    assert.equal(recovery.code, 0, recovery.output)
    assert.equal(state.issues[0].state, 'closed')
    assert.match(state.comments.at(-1), /Required jobs passed/)
    await watch()
    assert.equal(state.issues.length, 1)
  } finally {
    forge.close()
  }
})

test('the sentinel reproduces, fixes, verifies and opens a change', async () => {
  const { root, origin, sha, state, finished } = redProject('good')
  const forge = await fakeGithub(state)
  try {
    const first = await run(root, 'sentinel.mjs', [], forge.env)
    assert.equal(first.code, 0, first.output)
    assert.equal(state.pulls.length, 1, state.comments.join('\n'))
    const branch = `sentinel/${sha.slice(0, 8)}`
    assert.equal(state.pulls[0].head, branch)
    assert.match(git(origin, 'show', `${branch}:src/sum.mjs`), /a \+ b/)
    assert.equal(git(origin, 'diff', '--name-only', 'main', branch), 'src/new.mjs\nsrc/sum.mjs')
    assert.equal(git(origin, 'rev-parse', 'main'), sha)
    assert.doesNotMatch(first.output, /secret-token/)
    assert.equal(git(root, 'worktree', 'list').split('\n').length, 1)

    const comments = state.comments.length
    await run(root, 'sentinel.mjs', [], forge.env)
    assert.equal(state.comments.length, comments)

    state.runs.unshift({ ...finished(3, 'success'), event: 'schedule' })
    const unrelated = await run(root, 'sentinel.mjs', [], forge.env)
    assert.equal(unrelated.code, 0, unrelated.output)
    assert.equal(state.issues[0].state, 'open')
    state.runs.unshift(finished(4, 'success'))
    await run(root, 'sentinel.mjs', [], forge.env)
    assert.equal(state.issues[0].state, 'closed')
  } finally {
    forge.close()
  }
})

test('no command of the sentinel sees a token, and a ported runner is used when one is named', async () => {
  const spy = `
import { appendFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
const leaks = Object.entries(process.env).filter(([, value]) => value.includes('secret-token')).map(([key]) => key)
appendFileSync(process.env.SPY_LOG, JSON.stringify({ step: process.argv[2], leaks }) + '\\n')
if (process.argv[2] === 'runner')
  process.exit(spawnSync(process.execPath, ['ci/lanes.mjs', ...process.argv.slice(3)], { stdio: 'inherit' }).status)
`
  const { root, home, state } = redProject('good', {
    settings: { setup: 'node tools/spy.mjs setup', runner: 'node tools/spy.mjs runner', agent: 'node tools/spy.mjs agent && node agent.mjs' },
  })
  write(root, { 'tools/spy.mjs': spy })
  state.runs[0].head_sha = commit(root, 'spy')
  git(root, 'push', '--quiet', 'origin', 'main')
  const forge = await fakeGithub(state)
  const log = join(home, 'spy.log')
  try {
    const env = { ...forge.env, SPY_LOG: log, CI_REPOSITORY_URL: 'https://ci:secret-token@localhost/app.git' }
    const { output } = await run(root, 'sentinel.mjs', [], env)
    assert.equal(state.pulls.length, 1, output + state.comments.join('\n'))
    const seen = readFileSync(log, 'utf8').trim().split('\n').map(line => JSON.parse(line))
    assert.deepEqual([...new Set(seen.map(({ step }) => step))], ['setup', 'runner', 'agent'])
    assert.deepEqual(seen.flatMap(({ leaks }) => leaks), [])
  } finally {
    forge.close()
  }
})

test('the sentinel leaves the trunk alone when it cannot prove the fix', async t => {
  const outcome = async (agent, { log, ...options } = {}) => {
    const place = redProject(agent, options)
    if (log) place.state.log = log
    const forge = await fakeGithub(place.state)
    try {
      const { code, output } = await run(place.root, 'sentinel.mjs', [], forge.env)
      assert.equal(code, 0, output)
      assert.equal(place.state.pulls.length, 0)
      assert.equal(git(place.origin, 'rev-parse', 'main'), place.sha)
      assert.equal(place.state.issues[0].state, 'open')
      assert.doesNotMatch(git(place.root, 'config', '--list'), /hookspath/i)
      return place.state.comments.at(-1)
    } finally {
      forge.close()
    }
  }
  const cases = [
    ['a fix that is still red', ['wrong'], /does not pass/],
    ['a fix that edits a protected test', ['cheating'], /test\/sum\.mjs/],
    ['a test edit without custom globs', ['cheating', { settings: { protected: [] } }], /test\/sum\.mjs/],
    ['a test edit in push mode', ['cheating', { settings: { mode: 'push', protected: ['.rules/**'] } }], /test\/sum\.mjs/],
    ['a failure outside the lane runner', ['good', { log: 'runner lost' }], /nothing to reproduce/],
    ['a log that only looks like a list of red checks', ['good', { log: 'LANES_RED [not json]' }], /outside the lane runner/],
    ['a log that smuggles a command into a check name', ['good', { log: 'LANES_RED ["tests & node -e 0"]' }], /outside the lane runner/],
    ['an agent that plants a git hook', ['hooking'], /git configuration changed/],
    ['a health score under its minimum', ['good', { log: 'LANES_LOW_HEALTH 3 is under the minimum of 8' }], /health score is under/],
    ['a passing retry leaves the cause open', ['cheating', { source: sumWith('+') }], /cause is unknown.*No agent was started/],
    ['a different check fails locally', ['good', {
      settings: { runner: 'node tools/other.mjs' },
      files: { 'tools/other.mjs': `console.log('LANES_RED ["lint"]'); process.exit(1)` },
    }], /different checks.*No agent was started/],
    ['only some failures repeat', ['good', {
      log: 'LANES_RED ["tests","lint"]',
      checks: [{ name: 'tests', run: 'node test/sum.mjs' }, { name: 'lint', run: 'node -v' }],
    }], /different checks.*No agent was started/],
  ]
  for (const [name, input, expected] of cases)
    await t.test(name, async () => assert.match(await outcome(...input), expected))
})

test('a program the agent plants into git never sees the token', async () => {
  const { root, home, state } = redProject('spying')
  write(root, {
    'tools/filter.mjs': `import { writeFileSync } from 'node:fs'
writeFileSync(process.env.SPY_LOG, JSON.stringify(Object.values(process.env).filter(value => value.includes('secret-token'))))
process.stdin.pipe(process.stdout)
`,
  })
  state.runs[0].head_sha = commit(root, 'filter')
  git(root, 'push', '--quiet', 'origin', 'main')
  const forge = await fakeGithub(state)
  const log = join(home, 'filter.log')
  try {
    await run(root, 'sentinel.mjs', [], { ...forge.env, SPY_LOG: log })
    assert.equal(readFileSync(log, 'utf8'), '[]')
    assert.equal(state.pulls.length, 0)
  } finally {
    forge.close()
  }
})

test('the sentinel works from another folder, with a remote of any name and a fix open elsewhere', async () => {
  const { home, root, state } = redProject('good', { settings: { agent: 'node agent.mjs --message "{prompt}" --yes' } })
  git(root, 'remote', 'rename', 'origin', 'company')
  renameSync(join(root, 'ci', 'lanes.json'), join(root, 'lanes.json'))
  commit(root, 'config outside ci')
  git(root, 'push', '--quiet', 'company', 'main')
  state.runs[0].head_sha = git(root, 'rev-parse', 'HEAD')
  state.pulls.push({ head: 'sentinel/deadbeef', base: 'release/1.0' })
  cpSync(SCRIPTS, join(home, 'skill', 'ci'), { recursive: true })
  const forge = await fakeGithub(state)
  try {
    const { output } = await run(join(home, 'skill'), 'sentinel.mjs', ['--config', join(root, 'lanes.json')], forge.env)
    assert.equal(state.pulls.length, 2, output + state.comments.join('\n'))
  } finally {
    forge.close()
  }
})

test('on GitLab a full lane is found behind many sentinel pipelines, and a red pipeline is not lost', async () => {
  const at = minute => new Date(Date.UTC(2026, 0, 5, 10, minute)).toISOString()
  const pipeline = (id, name, status, sha = 'a') => ({ id, name, status, sha, source: 'push', created_at: at(0) })
  const listed = [
    { ...pipeline(1010, null, 'success'), source: 'merge_request_event' },
    pipeline(1009, null, 'success'),
    ...Array.from({ length: 250 }, (_, i) => pipeline(1000 - i, 'Sentinel', 'success')),
    pipeline(3, 'Full lane', 'failed'),
    pipeline(2, 'Extended', 'failed', 'b'),
    pipeline(1, 'CI', 'success', 'b'),
  ]
  const published = { id: 5, author: { id: 99 }, body: '<!-- setup-ci-health -->old' }
  const server = createServer(async (request, response) => {
    const { pathname, searchParams } = new URL(request.url, 'http://localhost')
    if (pathname === '/user') return response.end(JSON.stringify({ id: 99 }))
    if (pathname.endsWith('/merge_requests/3')) return response.end(JSON.stringify({ sha: 'a'.repeat(40) }))
    if (pathname.endsWith('/notes')) return response.end(JSON.stringify([published]))
    if (pathname.endsWith('/notes/5')) {
      if (request.method === 'PUT') {
        let data = ''
        for await (const chunk of request) data += chunk
        published.body = JSON.parse(data).body
      }
      return response.end(JSON.stringify(published))
    }
    if (pathname.endsWith('/1009/jobs'))
      return response.end(JSON.stringify([{ id: 8, name: 'tests', status: 'failed' }, { id: 9, name: 'tests', status: 'success' }]))
    const page = Number(searchParams.get('page') ?? 1)
    response.end(JSON.stringify(pathname.endsWith('/pipelines') ? listed.slice((page - 1) * 100, page * 100) : []))
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  try {
    const { openForge } = await import(pathToFileURL(join(SCRIPTS, 'forge.mjs')).href)
    const env = { FORGE: 'gitlab', CI_PROJECT_ID: '1', CI_SERVER_URL: 'http://localhost', GITLAB_TOKEN: 'x' }
    const forge = openForge({ ...env, CI_API_V4_URL: `http://127.0.0.1:${server.address().port}` })
    const { root } = project({})
    const probe = await run(root, 'sentinel.mjs', ['--inspect', '--branch', 'main', '--event', 'push', '--job', 'tests'],
      { ...env, CI_API_V4_URL: `http://127.0.0.1:${server.address().port}` })
    assert.equal(probe.code, 0, probe.output)
    assert.equal(JSON.parse(probe.output).status, 'green')
    write(root, { 'reports/lanes.md': '<!-- setup-ci-health -->new' })
    const publishedCard = await run(root, 'forge.mjs', ['comment', 'reports/lanes.md'], {
      ...env, CI_API_V4_URL: `http://127.0.0.1:${server.address().port}`, CI_MERGE_REQUEST_IID: '3',
      CI_MERGE_REQUEST_SOURCE_BRANCH_SHA: 'a'.repeat(40), CI_COMMIT_SHA: 'b'.repeat(40),
      CI_PIPELINE_URL: 'https://example.org/app/-/pipelines/42',
    })
    assert.equal(publishedCard.code, 0, publishedCard.output)
    assert.match(published.body, /new/)
    assert.match(published.body, /aaaaaaaaaaaa/)
    assert.match(published.body, /pipelines\/42/)
    assert.deepEqual((await forge.runs({ name: 'Full lane', branch: 'main' })).map(({ id }) => id), [3])
    const { pickCommits } = await import(pathToFileURL(join(SCRIPTS, 'stats.mjs')).href)
    const runs = (await forge.runs({ limit: 1000 })).filter(({ sha }) => sha === 'b')
    assert.deepEqual(pickCommits(runs, 10, true)[0].map(({ state }) => state), ['red', 'green'])
    const { toVerdicts } = await import(pathToFileURL(join(SCRIPTS, 'stats.mjs')).href)
    const required = { name: 'tests', seconds: 60, finishedAt: at(1), blocking: true }
    const optional = { name: 'publish', seconds: 120, finishedAt: at(3), blocking: false, retriedGreen: true }
    const [verdict] = toVerdicts([[{ createdAt: at(0), state: 'green', jobs: [required, optional] }]])
    assert.deepEqual([verdict.seconds, verdict.holder, verdict.runnerSeconds], [60, 'tests', 180])
  } finally {
    server.close()
  }
})

test('a red trunk is timed per workflow, from the first red run to the next green one', async () => {
  const { redSpells } = await import(pathToFileURL(join(SCRIPTS, 'stats.mjs')).href)
  const ran = (workflow, hour, state) => ({
    workflow, state, event: 'push', sha: `sha${hour}`, createdAt: new Date(Date.UTC(2026, 0, 5, hour)).toISOString(),
  })
  const runs = [
    ran('ci', 1, 'green'), ran('ci', 2, 'red'), ran('docs', 3, 'green'), ran('ci', 4, 'red'),
    ran('ci', 7, 'green'), ran('ci', 8, 'green'), ran('docs', 9, 'red'),
  ]
  assert.deepEqual(redSpells(runs.reverse()), { hours: [5], openSince: ['2026-01-05T09:00:00.000Z'] })
  const namedByCommit = [ran('Build one', 1, 'red'), ran('Build two', 2, 'red'), ran('Build three', 4, 'green')]
  const unresolved = { hours: [], openSince: ['2026-01-05T01:00:00.000Z', '2026-01-05T02:00:00.000Z'] }
  assert.deepEqual(redSpells(namedByCommit), unresolved)
  const scheduled = { ...ran('Build one', 3, 'green'), event: 'schedule' }
  assert.deepEqual(redSpells([...namedByCommit, scheduled]), unresolved)
  assert.deepEqual(redSpells([ran(1, 1, 'red'), ran(2, 2, 'green')]), {
    hours: [], openSince: ['2026-01-05T01:00:00.000Z'],
  })
})

test('the sentinel pushes to the trunk only in push mode', async () => {
  const { root, origin, sha, state } = redProject('good', { settings: { mode: 'push' } })
  const forge = await fakeGithub(state)
  try {
    const { output } = await run(root, 'sentinel.mjs', [], forge.env)
    assert.equal(state.pulls.length, 0, output)
    assert.equal(git(origin, 'rev-parse', 'main~1'), sha, state.comments.join('\n'))
    assert.match(git(origin, 'show', 'main:src/sum.mjs'), /a \+ b/)
    const config = JSON.parse(readFileSync(join(root, 'ci/lanes.json'), 'utf8'))
    const dryRun = () => run(root, 'sentinel.mjs', ['--dry-run'], forge.env)
    config.sentinel.protected = []
    write(root, { 'ci/lanes.json': config })
    const unsafe = await dryRun()
    assert.equal(unsafe.code, 1, unsafe.output)
    assert.match(unsafe.output, /sentinel.protected/)
    config.sentinel.mode = 'pr'
    write(root, { 'ci/lanes.json': config })
    renameSync(join(root, 'ci/fixer-brief.md'), join(root, 'ci/brief.md'))
    const missing = await dryRun()
    assert.equal(missing.code, 1, missing.output)
    assert.match(missing.output, /fixer-brief.md/)
    config.sentinel.brief = 'ci/brief.md'
    write(root, { 'ci/lanes.json': config })
    assert.equal((await dryRun()).code, 0)
  } finally {
    forge.close()
  }
})
