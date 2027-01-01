---
name: livrer
description: The only path for writing product code. Use as soon as a request changes a behaviour of the application — "add", "fix", "the field should", "the screen must", "bug:", "refactor:", an audit finding, a resumption. Scopes the request through a brainstorm then a validated contract, writes it as a JSON task list of lots of cases — one rule, its examples and counterexamples, its test — writes every test first, each seen red by the judge when it is frozen, then the smallest code that turns them all green, audits, dispatches the breaker on each lot's diff, then commits each lot and pushes the branch. Never for a plain read, an explanation, a document, an email or tooling.
argument-hint: "<product reference | bug: symptom | refactor: area>"
---

# livrer

You do the work yourself: contract, tests, code, evidence. The only agents you dispatch are read-only: `counterproof:breaker`, on the contract of a feature or a bug, then on each lot's diff once its cases are green; `counterproof:critique`, on the captures of a lot that changes a screen. No breaker runs between cases. The counterproof rules of the session context and the repository's `CLAUDE.md` apply. **Read the repository's `.claude/livrer.md` before scoping**: targeted commands, full suite, inventories, task list folder; it overrides this skill. The human who decides is the one the session context names.

> The product decides. The test engraves, seen red before the code. The smallest code turns it green. The breaker contradicts.

## State at launch

Read it first: `git fetch`, `git status -sb` and `git rev-parse --short HEAD`.

## The flow

`feature` and `bug: symptom` go `ALL TESTS RED → SMALLEST CODE → ALL GREEN` after a validated and criticised contract; `refactor: area` goes `ALL TESTS FROZEN GREEN → CHANGED → ALL GREEN`. A request that changes no product behaviour stops: say so, launch nothing. A question ("why…") is answered by reading, and the defect it reveals becomes the argument of a livrer.

The task list is the contract, readable by a human: an objective, an end criterion, and the whole request as ordered lots — the steps — each made of cases, a rule with its examples and counterexamples written `input → output`. The judge works on one lot at a time, the first not yet closed; the next opens once `--commit` closes it. Its evidence (fingerprints, logs, the production as it was before the code) lives in the judge's own folder next to it, `<task list>.juge/`, which nobody edits.

`ETAT` means `node ${CLAUDE_PLUGIN_ROOT}/skills/livrer/scripts/etat-du-lot.mjs`, run from the repository root. One call per phase:

| Command | Effect |
|---|---|
| `ETAT <task list>` | judges the task list: `LIVRABLE` once every lot is closed (and, where git runs, its commit seen), or what is missing, lot by lot |
| `ETAT <task list> --gel [ids]` | before any code, plays each case's command (`cmd` with `{test}` replaced by the case's test file, or the case's own `cmd`) and freezes it only on the expected result: an assertion red (green in `refactor`); without ids, every case of the open lot not yet frozen |
| `ETAT <task list> --vert [ids]` | after the code, replays each frozen case: green only if neither its test nor its command moved since the freeze |
| `ETAT <task list> --regel <id>` | a test touched after its freeze (lint, type, a neighbour, a wrong expected value): replays it on the production as it was before the code, puts the code back, refreezes only on the expected result |
| `ETAT <task list> --breaker CLEAR\|COUNTEREXAMPLE\|ARBITRAGE "<quote>"` | records the breaker's verdict on the open lot as it stands; the judge computes the fingerprint itself |
| `ETAT <task list> --grille` | on a lot that changes a screen: seals its captures and its finishing grid on the screen as it stands; two rounds at most between two verdicts of the breaker |
| `ETAT <task list> --commit` | once the open lot is ready: closes it, which opens the next, writes the commit message (the lot's objective, then one line per case; every closed lot git has not seen committed goes in the same message) and prints the `git commit -F <message> -- <paths>` command, the new files to add, the files left out and the neighbour's changes the commit would carry |
| `ETAT <task list> --prochaine` | the follow-up: phase of the open lot, one line per lot (closed and its commit, open with its green cases, to come), current case: read it this way after a resumption |

The judge writes each case's `etat` (`todo`, `rouge`, `fige`, `vert`) in the task list; it judges from what it saw, never from that field.

Each phase is read in full when entering it:

1. **SCOPE** — `${CLAUDE_PLUGIN_ROOT}/skills/livrer/references/cadrage.md`. A feature or a bug has neither test nor code before `cadrage.valide` and a closed `cadrage.critique`: the breaker's `CLEAR`, or the human's arbitration quoted at the cap.
2. **MAP, WRITE THE CASES, LOOP** — `${CLAUDE_PLUGIN_ROOT}/skills/livrer/references/boucle.md`. One task list per session, the whole request in it; per lot, every test written and frozen red first, then the smallest code for all of them, then `--vert`, with no breaker in between. Production code is never removed to see a red again.
3. **FINAL PASS, AUDIT, BREAKER** — `${CLAUDE_PLUGIN_ROOT}/skills/livrer/references/passe-finale.md`. Per lot: audit measured in its `audit`, one capped breaker pass on its delta.
4. **COMMIT, NEXT LOT** — `ETAT --commit` closes the lot and writes the message, which you complete in the repository's words when the repository's commit rules ask for more; the commit goes out under the pre-commit hook, the lot's targeted tests already green; if it cannot go out, the next `--commit` carries it. Back to 2 with the next lot.
5. **PUSH, DELIVERED** — `ETAT` returns `LIVRABLE` once every lot is closed by `--commit`, and, where git runs, its commit seen; where git does not run, the judge asks no commit and the report gives the local state. When the session has no open task list left, its branch is pushed in the background, the pre-push hook plays the full suite once, and the PR is opened. Then the report. The end-of-turn guard replays the judge on the task list the session wrote or passed to `ETAT`, refuses a `Delivered` it does not carry, and deletes the task list and its judge's folder on an accepted `Delivered`.

After a compaction or a resumption, the session context lists the repository's open task lists with their phase and current case: re-read that phase's reference and `ETAT <task list> --prochaine` before acting.

## Shell moves

The guards refuse the other forms; take these from the start.

- A verdict is read on its own exit code: `<cmd> > "$LOG" 2>&1; echo "EXIT=$?"`, or `set -o pipefail; <cmd> | tail -20; echo "EXIT=$?"`.
- During the loop, only the targeted commands of `.claude/livrer.md`. The full suite runs once, before the push: the pre-push hook plays it; a repository without one chains it in front of the push, `<suite> > "$LOG" 2>&1 && git push -u origin <branch>`. Whichever plays the suite is prefixed with the machine's lock, `lockf -k /tmp/counterproof.suites.lock`, where `lockf` exists.
- A script goes to the scratchpad and runs in the same call, python or node being its only interpreter: `cat > <scratchpad>/x.py <<'E'`, its body, then `python3 <scratchpad>/x.py`; one that only reads may go straight through a quoted heredoc to python or node; never `sed -i`.
- A working branch is pushed once the suite passes, and its PR opened (`gh pr create`). A protected branch — `main`, `production`, `pre-production`, `formation`, origin's default branch, or the list `branchesProtegees` of the plugin's settings — receives a push only on the human's order, `PUSH_DEMANDE=1`; a merge only on their order or on their answer to a question that names the PR, `MERGE_DEMANDE=1 gh pr merge <number>`.
- A red at the commit or the push is attributed by its cause. The batch's own, its side effects, or a neighbour's change that affects the batch: fixed in the batch. A neighbour's batch in progress on the same tree: what passes is committed, and the report gives the local state — task list `LIVRABLE`, the commit and its SHA, the neighbour's red named with its cause.

## Scope

- No tooling committed in a product batch; a measuring script lives in the scratchpad and proves nothing.
- No reading outside the map. A file outside the map is added to `fichiers` with its reason, then taken.
- A defect found on the way becomes a case. A rule coming from an audit, an agent or another session is a hypothesis checked against the code before the first freeze.
- An option offered to the human treats the whole cause, in the screen's vocabulary, and rests on the writer and the reader of the data, measured.

## Report

A short account, between developers: what the feature does now, where the code lives, what proves it. The raw evidence lives with the judge, which the guard deletes on `Delivered`: the report does not copy it, and cites neither the task list nor case ids.

```markdown
## Delivered — <screen>: <the feature in one line>

- **<capability>** — <what it does now; the defect before, in numbers: "1 h counted instead of 5 min">. `<file:line>` · `<targeted command>`: failed before the code on <the assertion: 10 instead of 8>, EXIT=0 after
- …

Code: <+a −s> in production · <what was absorbed or deleted>
Checked: `<suite>` <n> tests EXIT=0 · <journey replayed at 320, 375 and 1,280 px, and the grid's remaining « non » with their reasons, when a screen changes> · breaker <found nothing | what it found, closed by what>
Commit: <sha> · <pushed to <branch>, PR <url> | local, <n> ahead of upstream: why>
Data: <what the batch changes outside the repository: migration, settings rewritten at startup>
```

- One bullet per capability, never one per case; each sentence of the request finds its own.
- The vocabulary is the code's and the feature's. livrer's internal words (case, rule, fingerprint, freeze, `CLEAR`) and numbers without units stay out.
- Each bullet that fixes a defect ends on its evidence: the targeted command, the assertion it failed on before the code, and its `EXIT=0` after. The report is written in the user's language, but `EXIT=0` stays literal: "it passes now" proves nothing.
- `Data` appears only when it has content, with any mishap that touched real data.
- Nothing else: no section of decisions, leftovers or limits. A decision settled by the human is told in the bullet it changed; what remains has been done or has gone out as a question.
- Fifteen lines at most.

Any edit after the breaker changes the fingerprint and reruns it on the delta. The release inventory and the release email belong to the `publier` skill.

## Blocked

Only if a product rule is missing or contradicts itself after reading the judge in full, if an indispensable system is out of reach, or if a counterexample reveals an unsettled decision: the question goes out through `AskUserQuestion`, and the report, titled `## Blocked — <screen>`, says in one sentence what is done and what the answer will decide. A mechanical problem (database down, stale `dist`, migration not applied) does not block: it is a workstation to set right. A push to a protected branch or a merge that waits for the human's order does not block either: the report gives the local state, SHA and lead over upstream.
