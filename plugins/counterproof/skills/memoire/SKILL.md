---
name: memoire
description: Convention and check of Claude Code's memory notebooks (`~/.claude/projects/*/memory/`). Use before writing, modifying or deleting a note or a `MEMORY.md`, then to check the notebook. Never for a repository's code.
---

# memoire

One convention for all projects. Each project's `MEMORY.md` is a router: it says which note to look in, it holds no knowledge.

## What goes in, what goes out

- **In**: a decision or a preference of the human who decides, or a trap whose rediscovery costs clearly more than its check, and that neither the code, nor a test, nor a lint, nor a hook, nor the counterproof rules, nor the user's `~/.claude/CLAUDE.md`, nor the repository's `CLAUDE.md`, nor a skill holds.
- **Out**: as soon as one of these mechanisms holds it, or it contradicts the user's `~/.claude/CLAUDE.md` (which prevails). The note is deleted, not kept "encoded".
- **Out as well**: the state of a piece of work (task list, plan in progress, "not pushed yet"), an incident story, a URL not rechecked. What is finished is read in git.

## Shape

- Frontmatter `name` (= file name), `description` (one line, used for recall), `type`: `user | feedback | project | reference`.
- Ten non-empty lines at most: fact → mechanism → evidence.
- Evidence cites a file that exists, or a symbol findable with `git grep`, never a line number: it drifts at the first tidy-up.
- No count that goes stale: keep the command that produces it. A date only serves to date a decision of the human.

## Check

`node ${CLAUDE_PLUGIN_ROOT}/skills/memoire/scripts/verifier.mjs [project name fragment]`, after any write in a notebook.

It refuses, in each notebook: an unrouted note, a dead link, a missing field, a `type` outside the taxonomy, a `name` that does not match the file, a note over ten lines, a router over sixty, a cited path that exists neither in the repository, nor in its neighbours, nor in the notebook, and a line number.
