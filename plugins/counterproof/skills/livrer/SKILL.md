---
name: livrer
description: The only path for writing product code. Use as soon as a request changes a behaviour of the application — "add", "fix", "the field should", "the screen must", "bug:", "refactor:", an audit finding, a resumption. Scopes the request through a brainstorm then a validated contract, cuts it into a JSON task list of one behaviour per line, writes every test of the task list first, each seen red by the judge when it is frozen, then the smallest code that turns them all green, audits, then dispatches the final breaker on the whole diff. Never for a plain read, an explanation, a document, an email or tooling.
argument-hint: "<product reference | bug: symptom | refactor: area>"
---

# livrer

You do the work yourself: contract, tests, code, evidence. The only agent you dispatch is `counterproof:breaker`, read-only, twice: on the contract of a feature or a bug, then on the whole diff once the entire task list is green. No breaker runs between steps. The counterproof rules of the session context and the repository's `CLAUDE.md` apply. **Read the repository's `.claude/livrer.md` before scoping**: targeted commands, full suite, inventories, task list folder; it overrides this skill. The human who decides is the one the session context names.

> The product decides. The test engraves, seen red before the code. The smallest code turns it green. The breaker contradicts.

## State at launch

Read it first: `git rev-parse --short HEAD` and `git status --short`.

## The flow

`feature` and `bug: symptom` go `ALL TESTS RED → SMALLEST CODE → ALL GREEN` after a validated and criticised contract; `refactor: area` goes `ALL TESTS FROZEN GREEN → CHANGED → ALL GREEN`. A request that changes no product behaviour stops: say so, launch nothing. A question ("why…") is answered by reading, and the defect it reveals becomes the argument of a livrer.

`ETAT` means `node ${CLAUDE_PLUGIN_ROOT}/skills/livrer/scripts/etat-du-lot.mjs`, run from the repository root:

| Command | Effect |
|---|---|
| `ETAT <task list>` | judges the batch: `LIVRABLE` or the list of what is missing |
| `ETAT <task list> --gel Sn` | before any code, plays `cmd` and freezes only on the expected result: an assertion red (green in `refactor`); then writes `vu_au_gel`, `sha_test` and the production as it is before the code (`avant`) |
| `ETAT <task list> --regel Sn` | a test touched after its freeze (lint, type, a neighbour, a wrong expected value): replays it on the production as it was before the code (`avant`), then puts the code back; refreezes only on the expected result, and sends the step back to its `cmd` and its `preuve` |
| `ETAT <task list> --empreinte` | fingerprint of the batch |
| `ETAT <task list> --prochaine` | phase of the batch and current step, without its earlier states: read it this way, never through the whole JSON |

Each phase is read in full when entering it:

1. **SCOPE** — `${CLAUDE_PLUGIN_ROOT}/skills/livrer/references/cadrage.md`. A feature or a bug has neither test nor code before `contrat.valide` and a closed `contrat.critique`: the breaker's `CLEAR`, or the human's arbitration quoted at the cap.
2. **MAP, CUT, LOOP** — `${CLAUDE_PLUGIN_ROOT}/skills/livrer/references/boucle.md`. One task list per session: every test written and frozen red first, then the smallest code for all of them, then every `cmd` green, with no breaker in between. Production code is never removed to see a red again.
3. **FINAL PASS, AUDIT, BREAKER** — `${CLAUDE_PLUGIN_ROOT}/skills/livrer/references/passe-finale.md`. Audit measured in `final.audit`, one capped breaker pass on the delta.
4. **DELIVERED** — `ETAT` returns `LIVRABLE`, then the report. The end-of-turn guard replays this judge on the task list the session wrote or passed to `ETAT`, refuses a `Delivered` it does not carry, and deletes the task list of an accepted `Delivered`.

After a compaction or a resumption, the session context lists the repository's open task lists with their phase and next step: re-read that phase's reference and `ETAT <task list> --prochaine` before acting.

## Shell moves

The guards refuse the other forms; take these from the start.

- A verdict is read on its own exit code: `<cmd> > "$LOG" 2>&1; echo "EXIT=$?"`, or `set -o pipefail; <cmd> | tail -20; echo "EXIT=$?"`.
- During the loop, only the targeted commands of `.claude/livrer.md`; the full suite runs only inside the commit command, in front of it.
- A measuring or transforming script is written with Write in the scratchpad, then run; never a heredoc feeding an interpreter, never `sed -i`.
- Push and PR: `PUSH_DEMANDE=1`, only when the human's last message asks for it.

## Scope

- No tooling committed in a product batch; a measuring script lives in the scratchpad and proves nothing.
- No reading outside the map. A file outside the map is added to `carte.prod` with its reason, then taken.
- A defect found on the way becomes a step. A `must` coming from an audit, an agent or another session is a hypothesis checked against the code before the first step.
- An option offered to the human treats the whole cause, in the screen's vocabulary, and rests on the writer and the reader of the data, measured.

## Report

A short account, between developers: what the feature does now, where the code lives, what proves it. The raw evidence lives in the task list, which the judge reads and the guard deletes on `Delivered`: the report does not copy it, and cites neither the task list nor step numbers.

```markdown
## Delivered — <screen>: <the feature in one line>

- **<capability>** — <what it does now; the defect before, in numbers: "1 h counted instead of 5 min">. `<file:line>` · `<targeted command>`: failed before the code on <the assertion: 10 instead of 8>, EXIT=0 after
- …

Code: <+a −s> in production · <what was absorbed or deleted>
Checked: `<suite>` <n> tests EXIT=0 · <journey replayed at 375 and 1,280 px, when a screen changes> · breaker <found nothing | what it found, closed by what>
Data: <what the batch changes outside the repository: migration, settings rewritten at startup>
```

- One bullet per capability, never one per step; each sentence of the request finds its own.
- The vocabulary is the code's and the feature's. livrer's internal words (step, must, fingerprint, freeze, `CLEAR`) and numbers without units stay out.
- Each bullet that fixes a defect ends on its evidence: the targeted command, the assertion it failed on before the code, and its `EXIT=0` after. The report is written in the user's language, but `EXIT=0` stays literal: "it passes now" proves nothing.
- `Data` appears only when it has content, with any mishap that touched real data. A commit that went out adds `Commit: <sha> · <lead over upstream>`.
- Nothing else: no section of decisions, leftovers or limits. A decision settled by the human is told in the bullet it changed; what remains has been done or has gone out as a question.
- Fifteen lines at most.

Any edit after the breaker changes the fingerprint and reruns it on the delta. A commit is free; if it goes out, the full suite of `.claude/livrer.md` precedes it. Push and PR: the human, then the `publier` skill for the inventory, the PR and the release email.

## Blocked

Only if a product rule is missing or contradicts itself after reading the judge in full, if an indispensable system is out of reach, or if a counterexample reveals an unsettled decision: the question goes out through `AskUserQuestion`, and the report, titled `## Blocked — <screen>`, says in one sentence what is done and what the answer will decide. A mechanical problem (database down, stale `dist`, migration not applied) does not block: it is a workstation to set right. A push, a PR or a merge that waits for the human's message does not block either: the report gives the local state, SHA and lead over upstream.
