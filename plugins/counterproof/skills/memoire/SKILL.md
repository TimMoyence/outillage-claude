---
name: memoire
description: Convention, check and continuous improvement of Claude Code's memory notebooks (`~/.claude/memory/` for every project, `~/.claude/projects/*/memory/` for one). Use before writing, modifying or deleting a note or a `MEMORY.md`, to check the notebooks, and for the transcript review the session start announces. Never for a repository's code.
---

# memoire

One convention for all projects. Each `MEMORY.md` is a router: it says which note to look in, it holds no knowledge.

## Two notebooks, one place per fact

- **Global**: `~/.claude/memory/`, loaded in every project, new ones included, by one line of the user's `~/.claude/CLAUDE.md`: `@~/.claude/memory/MEMORY.md`. It holds who the human is and the preferences true in more than one project.
- **Project**: `~/.claude/projects/<encoded path>/memory/`, for what only this repository needs. A project note may link a global one by `[[name]]`; it never repeats it.
- A fact lives in one note. Found in two projects, it moves to the global notebook and the project copies are deleted. A project router carries no boilerplate: the convention lives here.

## What goes in, what goes out

Place each fact on the lowest rung that holds it, and only there: a test, a lint or a hook → the repository's `CLAUDE.md` → a skill → the user's `~/.claude/CLAUDE.md` → a global note → a project note.

- **In**: a decision or a preference of the human who decides, or a trap whose rediscovery costs clearly more than its check, that no higher rung holds.
- **Out**: as soon as a higher rung holds it, or it contradicts the user's `~/.claude/CLAUDE.md` (which prevails). The note is deleted, not kept "encoded".
- **Out as well**: the state of a piece of work (task list, plan in progress, "not pushed yet"), an incident story, a URL not rechecked. What is finished is read in git.

## Shape

- Frontmatter `name` (= file name), `description` (one line, used for recall), `type`: `user | feedback | project | reference`.
- Ten non-empty lines at most: fact → mechanism → evidence.
- Evidence cites a file that exists, or a symbol findable with `git grep`, never a line number: it drifts at the first tidy-up.
- No count that goes stale: keep the command that produces it. A date only serves to date a decision of the human.

## Check

`node ${CLAUDE_PLUGIN_ROOT}/skills/memoire/scripts/verifier.mjs [notebook name fragment | global]`, after any write in a notebook. The session start runs it on the global notebook and the session's own, and names what fails.

It refuses, in each notebook: an unrouted note, a dead link, a missing field, a `type` outside the taxonomy, a `name` that does not match the file, a note over ten lines, a router over sixty, a cited path that exists neither in the repository, nor in its neighbours, nor in the notebook, a line number, and a skill cited under a plugin name that no longer exists.

## Transcript review

Claude Code deletes transcripts after `cleanupPeriodDays`: the review runs before. The session start reminds the human when the last one is over seven days old.

1. `node ${CLAUDE_PLUGIN_ROOT}/skills/memoire/scripts/retours.mjs`: per project, the human's corrections, the interruptions, the guard refusals since the last review, and the GitNexus graph against `git grep` word searches on an identifier, with the sessions that consulted the graph before their first code edit.
2. Each correction is triaged to the lowest rung that would have prevented it (list above): a guard or a test when the move can be refused mechanically, a skill when it is a method, a note when it is a preference. A correction already held by a rung, yet repeated, means that rung is not read at the right moment: fix the rung, never add a note beside it.
3. A guard refusal repeated across sessions is a form the agent does not know before trying: the fix goes into the rule or the skill that leads to the move, not into the guard.
4. A project where word searches outnumber the graph, or where under half the editing sessions consulted it first, has a rung that sends to `git grep` before the graph (its `CLAUDE.md`, its `.claude/livrer.md`, a skill): that rung is rewritten.
5. `node ${CLAUDE_PLUGIN_ROOT}/skills/memoire/scripts/retours.mjs --marquer` dates the review once its triage is written.
