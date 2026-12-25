# Skills

My agent skills, the ones that earned a place in my daily work. Each one is small and harness-agnostic: plain prose that works with any model, on any OS, in Claude Code, Codex, Antigravity, Cursor and other Agent Skills harnesses. Adapt them freely.

## Install

The plugin is a managed bundle that updates with each release. skills.sh copies files you own and edit. Pick one per agent: installing both gives you every skill twice.

<details>
<summary><strong>Claude Code</strong></summary>

```bash
claude plugin marketplace add PetukhovArt/skills
claude plugin install petukhovart-skills@petukhovart-skills
```

To get releases automatically, turn on auto-update for the `petukhovart-skills` marketplace in `/plugin`, under Marketplaces. Otherwise run `claude plugin marketplace update petukhovart-skills`.

</details>

<details>
<summary><strong>Codex</strong></summary>

```bash
codex plugin marketplace add PetukhovArt/skills
codex plugin add petukhovart-skills@petukhovart-skills
```

</details>

<details>
<summary><strong>Antigravity</strong></summary>

```bash
agy plugin install https://github.com/PetukhovArt/skills
```

</details>

<details>
<summary><strong>Any other agent, or editable files</strong> (manual updates)</summary>

```bash
npx skills@latest add PetukhovArt/skills -a <agent>  # cursor, opencode, windsurf, ...; omit -a to choose
```

To update, run `npx skills@latest update`, and re-run `add` to pick up new skills.

</details>

## Use

A user-invoked skill runs only when you name it:

| Agent | Type |
|---|---|
| Claude Code | `/setup-ci-health`, or `/petukhovart-skills:setup-ci-health` from the plugin |
| Codex | `$setup-ci-health`; `$` lists what is installed |
| Antigravity | `/setup-ci-health`, or `/petukhovart-skills:setup-ci-health` from the plugin |

## Skills

Skills live in buckets under [`skills/`](./skills), named for the step of the work where you reach for them. A bucket appears with its first skill.

- `shape/`: define the problem, its bounds and what "done" means before building
- `build/`: do the work
- `prove/`: show that it works
- `teach/`: pass the knowledge on

User-invoked skills run only when you type their name; model-invoked ones the agent may also reach for on its own.

### Shape

#### User-invoked

- [`raise-the-bar`](./skills/shape/raise-the-bar/SKILL.md): before any work starts, rewrites a task to the bar a top professional would set: the outcome behind it, a specific hard target, the raw material, the field's instruments and an outside judge.

### Build

#### User-invoked

- [`setup-ci-health`](./skills/build/setup-ci-health/SKILL.md): measures a project's CI, computes how fast it could be, looks for faster tools, and rebuilds it as two lanes: a fast verdict on every change that runs only what the diff can break, and a scheduled full run with a watcher that reports a red trunk and, when you allow it, has an agent fix it. Any stack, the runner in your CI's own language if you want it, GitHub or GitLab, a health score for each run, before and after numbers for your lead.

## License

[MIT](./LICENSE)
