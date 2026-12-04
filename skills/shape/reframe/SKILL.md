---
name: reframe
description: "Names what the user is building in the words experts and neighboring fields use, then rewrites the task with them."
disable-model-invocation: true
---

A task described in everyday words gets an everyday solution: the agent invents what a field already solved, under a name the user never typed. Find those names first, then rewrite the task with them, and hand it back for approval.

## Steps

1. **Read the source.** Start from the user's own description, files and code, not a summary of them. Done when you can say in one sentence what is being built and for whom.
2. **Pick the problem.** When the description fits more than one problem, list the two or three it could be: for each, the one term that names it and the sign that tells it apart from the others. Pick the most likely one and say why. Done when one problem is named, or the user is asked which.
3. **Terms.** Give 8 to 12 terms for that problem, ranked by how much each would change what gets built. For each: the term and its meaning in one plain sentence; the part of the user's description it names; one real project, paper or system that uses it that way, with a link; what it lets the user ask an agent for.
4. **Neighbors.** Name 2 or 3 fields that solved the same shape of problem under other names. For each: what carries over, where the analogy breaks, and which of its terms are worth taking.
5. **Gaps.** Name what the user did not mention but should care about: a failure mode, a constraint, a measure the field always tracks.
6. **Rewrite.** Output the task rewritten with the new terms. When the project keeps a glossary, list which terms belong in it as a proposal; do not edit it. Wait for the user's go.

## Sources

- Open every link and confirm it uses the term in that sense. Cut a citation you cannot confirm, and the term with it when nothing else backs it.
- No padding: a term that changes nothing about what gets built is left out, even if the list ends up shorter than 8.
