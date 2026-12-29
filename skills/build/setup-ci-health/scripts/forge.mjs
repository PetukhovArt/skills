#!/usr/bin/env node
import { execFile, execFileSync } from 'node:child_process'
import { readFileSync, realpathSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const MARKER = '<!-- setup-ci-health -->'

const PAGE = 100
const MAX_SUSPECTS = 15
const MAX_PIPELINES = 2000
const GREEN_LASTS_HOURS = 20
const MAX_COMMENT = 60_000

export const isEntry = url => {
  try {
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(url))
  } catch {
    return false
  }
}

export const remoteOf = cwd => {
  try {
    const names = execFileSync('git', ['remote'], { cwd, encoding: 'utf8', stdio: 'pipe' }).split(/\s+/).filter(Boolean)
    return names.length === 1 ? names[0] : 'origin'
  } catch {
    return 'origin'
  }
}

export const parseRemote = url => {
  const trim = path => path.replace(/^\/+/, '').replace(/\/+$/, '').replace(/\.git$/, '')
  const scp = /^[\w.-]+@([^:/]+):(.+)$/.exec(url)
  if (scp) return { host: scp[1], path: trim(scp[2]), server: `https://${scp[1]}` }
  const { protocol, hostname, host, pathname } = new URL(url)
  if (protocol === 'ssh:') return { host: hostname, path: trim(pathname), server: `https://${hostname}` }
  return { host, path: trim(pathname), server: `${protocol}//${host}` }
}

export const originOf = cwd => {
  try {
    const url = execFileSync('git', ['remote', 'get-url', remoteOf(cwd)], { cwd, encoding: 'utf8', stdio: 'pipe' })
    return parseRemote(url.trim())
  } catch {
    return { host: '', path: '', server: '' }
  }
}

const detectKind = (env, host) => {
  if (env.FORGE) return env.FORGE
  if (env.GITHUB_ACTIONS) return 'github'
  if (env.GITLAB_CI) return 'gitlab'
  if (host.includes('github')) return 'github'
  if (host.includes('gitlab')) return 'gitlab'
  throw new Error(`cannot tell the forge behind "${host}": set FORGE=github or FORGE=gitlab`)
}

const viaCli = (tool, host) => (method, route, body) =>
  new Promise((resolve, reject) => {
    const args = ['api', '--hostname', host, '--method', method, route]
    if (body) args.push('--input', '-', '--header', 'Content-Type: application/json')
    const child = execFile(tool, args, { maxBuffer: 256 << 20, windowsHide: true }, (error, stdout, stderr) =>
      error ? reject(new Error(`${tool} ${method} ${route}: ${(stderr || error.message).trim()}`)) : resolve(stdout),
    )
    child.stdin.on('error', () => {})
    child.stdin.end(body ? JSON.stringify(body) : undefined)
  })

const viaHttp = (root, headers) => async (method, route, body) => {
  const response = await fetch(`${root}/${route}`, {
    method,
    headers: { ...headers, ...(body && { 'Content-Type': 'application/json' }) },
    body: body && JSON.stringify(body),
  })
  const text = await response.text()
  if (!response.ok) throw new Error(`${method} ${route}: HTTP ${response.status} ${text.slice(0, 200)}`)
  return text
}

const pages = async (send, route, limit, { pick = page => page, keep = () => true, most = Infinity } = {}) => {
  const items = []
  for (let page = 1; items.length < limit && page * PAGE <= most; page++) {
    const glue = route.includes('?') ? '&' : '?'
    const batch = pick(JSON.parse(await send('GET', `${route}${glue}per_page=${PAGE}&page=${page}`)))
    items.push(...batch.filter(keep))
    if (batch.length < PAGE) break
  }
  return items.slice(0, limit)
}

const seconds = (from, to) => (from && to ? Math.max(0, (Date.parse(to) - Date.parse(from)) / 1000) : null)

const publisherOf = async (env, raw) => {
  const id = env.HEALTH_PUBLISHER_ID || JSON.parse(await raw('GET', 'user')).id
  if (!/^[1-9]\d*$/.test(String(id))) throw new Error('set HEALTH_PUBLISHER_ID to the numeric ID of the writing account')
  return String(id)
}

const upsert = async (notes, report, { sourceSha, runUrl, publisher, update, create, read }) => {
  const source = /^[0-9a-f]{12,64}$/i.test(sourceSha) ? `Source \`${sourceSha.slice(0, 12)}\`` : 'Source revision unavailable'
  const origin = runUrl ? `${source} · [CI run](${runUrl})` : source
  const body = `${MARKER}\n${origin}\n${report.slice(MARKER.length).trimStart()}`.slice(0, MAX_COMMENT)
  const owned = note => String((note.user ?? note.author)?.id) === publisher
  const existing = notes.find(note => owned(note) && note.body?.startsWith(MARKER))
  const written = existing ? await update(existing.id, body) : await create(body)
  if (written?.id == null) throw new Error('comment verification failed: no ID returned')
  const saved = await read(written.id)
  if (!owned(saved) || saved.body?.trimEnd() !== body.trimEnd())
    throw new Error('comment verification failed: check the publisher ID and saved report')
  return existing ? 'comment updated' : 'comment created'
}

const uniqueByRef = items => [...new Map(items.map(item => [item.ref, item])).values()]

const pushHeader = (server, user, token) => ({
  GIT_CONFIG_COUNT: '1',
  GIT_CONFIG_KEY_0: `http.${server}/.extraheader`,
  GIT_CONFIG_VALUE_0: `AUTHORIZATION: basic ${Buffer.from(`${user}:${token}`).toString('base64')}`,
})

const GITHUB_ROLES = ['admin', 'maintain', 'push', 'triage', 'pull']
const GITLAB_DEVELOPER = 30
const GITLAB_MAINTAINER = 40

const GITHUB_STATE = {
  success: 'green',
  failure: 'red',
  timed_out: 'red',
  startup_failure: 'red',
  cancelled: 'canceled',
}

const github = (env, origin) => {
  const repo = env.GITHUB_REPOSITORY ?? origin.path
  const server = env.GITHUB_SERVER_URL ?? origin.server
  const { host } = new URL(server)
  const token = env.GITHUB_TOKEN ?? env.GH_TOKEN
  const root = env.GITHUB_API_URL ?? (host === 'github.com' ? 'https://api.github.com' : `${server}/api/v3`)
  const headers = { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'User-Agent': 'setup-ci-health' }
  const raw = token ? viaHttp(root, headers) : viaCli('gh', host)
  const send = (method, route, body) => raw(method, `repos/${repo}/${route}`, body)
  const json = async (...args) => JSON.parse(await send(...args))
  const stateOf = item => (item.status === 'completed' ? (GITHUB_STATE[item.conclusion] ?? 'skipped') : 'running')

  return {
    kind: 'github',
    repo,
    pushEnv: () => (token ? pushHeader(server, 'x-access-token', token) : {}),
    access: async () => {
      const found = JSON.parse(await raw('GET', `repos/${repo}`))
      const rights = found.permissions ?? {}
      return {
        trunk: found.default_branch,
        issues: found.has_issues,
        role: GITHUB_ROLES.find(role => rights[role]) ?? 'unknown',
        canPush: Boolean(rights.push),
        canAdmin: Boolean(rights.admin),
      }
    },
    runs: async ({ name, branch, change, event, limit = 30 }) => {
      const query = new URLSearchParams({ ...(branch && { branch }), ...(event && { event }), ...(change && { event: 'pull_request' }) })
      const route = `actions/${name ? `workflows/${encodeURIComponent(name)}/` : ''}runs?${query}`
      const found = await pages(send, route, limit, { pick: page => page.workflow_runs })
      return found.map(run => ({
        id: run.id,
        sha: run.head_sha,
        state: stateOf(run),
        event: run.event,
        workflow: run.workflow_id,
        createdAt: run.created_at,
        url: run.html_url,
        reran: run.run_attempt > 1,
      }))
    },
    jobs: async run => {
      const found = await pages(send, `actions/runs/${run.id}/jobs?filter=latest`, 1000, { pick: page => page.jobs })
      return found.map(job => ({
        id: job.id,
        name: job.name,
        state: stateOf(job),
        blocking: true,
        queued: seconds(job.created_at, job.started_at),
        seconds: seconds(job.started_at, job.completed_at),
        finishedAt: job.completed_at,
        url: job.html_url,
        steps: job.steps,
      }))
    },
    steps: async job =>
      (job.steps ?? []).map(step => ({ name: step.name, seconds: seconds(step.started_at, step.completed_at) })),
    log: job => send('GET', `actions/jobs/${job.id}/logs`),
    merged: async (branch, limit) => {
      const query = new URLSearchParams({ state: 'closed', base: branch, sort: 'updated', direction: 'desc' })
      const found = await pages(send, `pulls?${query}`, limit)
      return found
        .filter(pull => pull.merged_at)
        .map(pull => ({ openedAt: pull.created_at, mergedAt: pull.merged_at }))
    },
    mergedBetween: async (from, to) => {
      const { commits } = await json('GET', `compare/${from}...${to}`)
      const suspects = commits.slice(-MAX_SUSPECTS).reverse().map(async commit => {
        const [pull] = await json('GET', `commits/${commit.sha}/pulls`)
        return pull
          ? { ref: `#${pull.number}`, title: pull.title, author: pull.user?.login ?? '', url: pull.html_url }
          : { ref: commit.sha.slice(0, 8), title: commit.commit.message.split('\n')[0], author: '', url: commit.html_url }
      })
      return uniqueByRef(await Promise.all(suspects))
    },
    openIssue: async (label, title) => {
      const found = await json('GET', `issues?state=open&labels=${encodeURIComponent(label)}&per_page=${PAGE}`)
      const issue = found.find(item => item.title === title && !item.pull_request)
      if (!issue) return null
      const notes = await pages(send, `issues/${issue.number}/comments`, 500)
      return { id: issue.number, url: issue.html_url, text: [issue.body, ...notes.map(note => note.body)].join('\n') }
    },
    createIssue: async ({ title, body, label }) => {
      const issue = await json('POST', 'issues', { title, body, labels: [label] })
      return { id: issue.number, url: issue.html_url, text: body }
    },
    commentIssue: (id, body) => send('POST', `issues/${id}/comments`, { body }),
    closeIssue: id => send('PATCH', `issues/${id}`, { state: 'closed' }),
    openChanges: async (prefix, base) => {
      const found = await pages(send, `pulls?${new URLSearchParams({ state: 'open', base })}`, 300)
      return found.filter(pull => pull.head.ref.startsWith(prefix)).map(pull => ({ url: pull.html_url }))
    },
    createChange: async ({ branch, base, title, body }) => {
      const pull = await json('POST', 'pulls', { head: branch, base, title, body })
      return { url: pull.html_url }
    },
    leftReport: async run => JSON.parse(await send('GET', `actions/runs/${run.id}/artifacts?per_page=1`)).total_count > 0,
    upsertComment: async report => {
      const event = env.GITHUB_EVENT_PATH ? JSON.parse(readFileSync(env.GITHUB_EVENT_PATH, 'utf8')) : {}
      const number = event.pull_request?.number
      if (!number) return 'not a pull request run, nothing to comment on'
      const expected = event.pull_request.head?.sha
      const notes = await pages(send, `issues/${number}/comments`, 500)
      if (expected && (await json('GET', `pulls/${number}`)).head.sha !== expected)
        return 'stale pull request run, keeping the current card'
      return upsert(notes, report, {
        sourceSha: expected,
        runUrl: env.GITHUB_RUN_ID && `${server}/${repo}/actions/runs/${env.GITHUB_RUN_ID}`,
        publisher: await publisherOf(env, raw),
        update: (id, body) => json('PATCH', `issues/comments/${id}`, { body }),
        create: body => json('POST', `issues/${number}/comments`, { body }),
        read: id => json('GET', `issues/comments/${id}`),
      })
    },
  }
}

export const sectionsOf = trace => {
  const open = new Map()
  const steps = []
  for (const [, edge, at, name] of trace.matchAll(/section_(start|end):(\d+):([\w.-]+)/g)) {
    if (edge === 'start') open.set(name, Number(at))
    else if (open.has(name)) steps.push({ name, seconds: Number(at) - open.get(name) })
  }
  return steps
}

const GITLAB_STATE = { success: 'green', failed: 'red', canceled: 'canceled', skipped: 'skipped', manual: 'skipped' }

const gitlab = (env, origin) => {
  const project = env.CI_PROJECT_ID ?? encodeURIComponent(origin.path)
  const server = env.CI_SERVER_URL ?? origin.server
  const token = env.GITLAB_TOKEN
  const raw = token
    ? viaHttp(env.CI_API_V4_URL ?? `${server}/api/v4`, { 'PRIVATE-TOKEN': token })
    : viaCli('glab', new URL(server).host)
  const send = (method, route, body) => raw(method, `projects/${project}/${route}`, body)
  const json = async (...args) => JSON.parse(await send(...args))
  const stateOf = item => GITLAB_STATE[item.status] ?? 'running'

  return {
    kind: 'gitlab',
    repo: env.CI_PROJECT_PATH ?? origin.path,
    pushEnv: () => (token ? pushHeader(server, 'oauth2', token) : {}),
    access: async () => {
      const found = JSON.parse(await raw('GET', `projects/${project}`))
      const { project_access: own, group_access: inherited } = found.permissions ?? {}
      const level = Math.max(own?.access_level ?? 0, inherited?.access_level ?? 0)
      return {
        trunk: found.default_branch,
        issues: found.issues_access_level !== 'disabled',
        role: `access level ${level}`,
        canPush: level >= GITLAB_DEVELOPER,
        canAdmin: level >= GITLAB_MAINTAINER,
      }
    },
    runs: async ({ name, branch, change, event, limit = 30 }) => {
      const query = new URLSearchParams({
        ...(branch && { ref: branch }),
        ...(event && { source: event }),
        ...(change && { source: 'merge_request_event' }),
      })
      const keep = run => !name || Boolean(run.name?.startsWith(name))
      const found = await pages(send, `pipelines?${query}`, limit, { keep, most: MAX_PIPELINES })
      return found.map(run => ({
        id: run.id,
        sha: run.sha,
        state: stateOf(run),
        event: run.source,
        workflow: run.name ?? run.source,
        createdAt: run.created_at,
        url: run.web_url,
        reran: false,
      }))
    },
    jobs: async run => {
      const found = await pages(send, `pipelines/${run.id}/jobs?include_retried=true`, 1000)
      const latest = new Map()
      for (const job of [...found].sort((a, b) => a.id - b.id)) latest.set(job.name, job)
      const failed = new Set(found.filter(job => job.status === 'failed').map(job => job.name))
      return [...latest.values()].map(job => ({
        id: job.id,
        name: job.name,
        state: stateOf(job),
        blocking: !job.allow_failure,
        queued: job.queued_duration,
        seconds: job.duration,
        finishedAt: job.finished_at,
        url: job.web_url,
        retriedGreen: job.status === 'success' && failed.has(job.name),
      }))
    },
    steps: async job => sectionsOf(await send('GET', `jobs/${job.id}/trace`)),
    log: job => send('GET', `jobs/${job.id}/trace`),
    merged: async (branch, limit) => {
      const query = new URLSearchParams({ state: 'merged', target_branch: branch, order_by: 'updated_at' })
      const found = await pages(send, `merge_requests?${query}`, limit)
      return found
        .filter(change => change.merged_at)
        .map(change => ({ openedAt: change.created_at, mergedAt: change.merged_at }))
    },
    mergedBetween: async (from, to) => {
      const { commits } = await json('GET', `repository/compare?from=${from}&to=${to}`)
      const suspects = commits.slice(-MAX_SUSPECTS).reverse().map(async commit => {
        const [change] = await json('GET', `repository/commits/${commit.id}/merge_requests`)
        return change
          ? { ref: `!${change.iid}`, title: change.title, author: change.author?.username ?? '', url: change.web_url }
          : { ref: commit.short_id, title: commit.title, author: '', url: commit.web_url }
      })
      return uniqueByRef(await Promise.all(suspects))
    },
    openIssue: async (label, title) => {
      const found = await json('GET', `issues?state=opened&labels=${encodeURIComponent(label)}&per_page=${PAGE}`)
      const issue = found.find(item => item.title === title)
      if (!issue) return null
      const notes = await pages(send, `issues/${issue.iid}/notes`, 500)
      const text = [issue.description, ...notes.map(note => note.body)].join('\n')
      return { id: issue.iid, url: issue.web_url, text }
    },
    createIssue: async ({ title, body, label }) => {
      const issue = await json('POST', 'issues', { title, description: body, labels: label })
      return { id: issue.iid, url: issue.web_url, text: body }
    },
    commentIssue: (id, body) => send('POST', `issues/${id}/notes`, { body }),
    closeIssue: id => send('PUT', `issues/${id}`, { state_event: 'close' }),
    openChanges: async (prefix, base) => {
      const found = await pages(send, `merge_requests?${new URLSearchParams({ state: 'opened', target_branch: base })}`, 300)
      return found.filter(change => change.source_branch.startsWith(prefix)).map(change => ({ url: change.web_url }))
    },
    createChange: async ({ branch, base, title, body }) => {
      const change = await json('POST', 'merge_requests', {
        source_branch: branch,
        target_branch: base,
        title,
        description: body,
        remove_source_branch: true,
      })
      return { url: change.web_url }
    },
    leftReport: async run => {
      const jobs = await pages(send, `pipelines/${run.id}/jobs?scope[]=success`, 1000)
      return jobs.some(job => job.artifacts?.some(file => file.file_type === 'archive'))
    },
    upsertComment: async report => {
      const number = env.CI_MERGE_REQUEST_IID
      if (!number) return 'not a merge request pipeline, nothing to comment on'
      const expected = env.CI_MERGE_REQUEST_SOURCE_BRANCH_SHA || env.CI_COMMIT_SHA
      const notes = await pages(send, `merge_requests/${number}/notes`, 500)
      if (expected && (await json('GET', `merge_requests/${number}`)).sha !== expected)
        return 'stale merge request pipeline, keeping the current card'
      return upsert(notes, report, {
        sourceSha: expected,
        runUrl: env.CI_PIPELINE_URL,
        publisher: await publisherOf(env, raw),
        update: (id, body) => json('PUT', `merge_requests/${number}/notes/${id}`, { body }),
        create: body => json('POST', `merge_requests/${number}/notes`, { body }),
        read: id => json('GET', `merge_requests/${number}/notes/${id}`),
      })
    },
  }
}

export const openForge = (env = process.env, cwd = process.cwd()) => {
  const origin = originOf(cwd)
  const kind = detectKind(env, origin.host)
  if (kind === 'github') return github(env, origin)
  if (kind === 'gitlab') return gitlab(env, origin)
  throw new Error(`no adapter for forge "${kind}"`)
}

const comment = async file => {
  let body
  try {
    body = readFileSync(file, 'utf8')
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
    body = `${MARKER}\n### Health unavailable\n\nThe job produced no report. Check setup and artifact delivery.`
  }
  if (!body.startsWith(MARKER)) throw new Error(`${file} is not a lane report`)
  const forge = openForge()
  console.log(await forge.upsertComment(body))
}

const firstWorked = async (forge, runs) => {
  for (const run of runs) {
    if (run.state === 'red') return null
    if (await forge.leftReport(run)) return run
  }
  return null
}

export const recentGreen = async (sha, name, now = Date.now()) => {
  if (!name) throw new Error('"fullLane" is missing in lanes.json, so its runs cannot be told from others')
  const forge = openForge()
  const runs = await forge.runs({ name, limit: 50 })
  const recent = runs.filter(
    run =>
      run.sha === sha &&
      ['green', 'red'].includes(run.state) &&
      now - Date.parse(run.createdAt) < GREEN_LASTS_HOURS * 3_600_000,
  )
  const worked = await firstWorked(forge, recent)
  console.log(`${sha.slice(0, 8)} ${worked ? `is already green: ${worked.url}` : 'has no recent green full lane'}`)
  return Boolean(worked)
}

const green = async sha => {
  const config = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'lanes.json'), 'utf8'))
  process.exitCode = (await recentGreen(sha, config.fullLane)) ? 0 : 1
}

if (isEntry(import.meta.url)) {
  const [command, value] = process.argv.slice(2)
  if (command === 'comment' && value)
    await comment(value).catch(error => {
      console.error(`forge: publication failed: ${error.message}`)
      process.exitCode = 1
    })
  else if (command === 'green' && value)
    await green(value).catch(error => {
      console.warn(`forge: ${error.message}`)
      process.exitCode = 1
    })
  else {
    const help = command === '--help'
    const usage = [
      'forge.mjs comment <file.md>   publish and verify the Health card of this pull or merge request',
      '  Reads the report as data. A missing file publishes Health unavailable.',
      '  Uses GITHUB_TOKEN or GH_TOKEN, GITLAB_TOKEN, otherwise authenticated gh or glab.',
      '  Set HEALTH_PUBLISHER_ID for app tokens. Otherwise reads the authenticated user ID.',
      '  Exit 0: created, updated, or skipped (stale head or no request). Exit 1: publication failed.',
      `forge.mjs green <sha>         exit 0 when the last full lane that ran its checks on this commit is green and under ${GREEN_LASTS_HOURS} hours old`,
    ]
    console[help ? 'log' : 'error'](usage.join('\n'))
    process.exitCode = help ? 0 : 2
  }
}
