---
"petukhovart-skills": minor
---

New skill `setup-ci-health`: checks what it can reach (forge, sign-in, runs, logs, rights), measures a project's CI, asks what the measurements cannot settle, and rebuilds it as a fast diff-scoped lane on every change plus a scheduled full lane, with a health score and a sentinel that reproduces a red trunk and prepares a verified fix. Works with GitHub and GitLab, any stack, with a contract and a conformance suite for porting the lane runner to a project's own language, and with a list of architecture checkers by language. The repo is now also a native Antigravity plugin, next to Claude Code and Codex.
