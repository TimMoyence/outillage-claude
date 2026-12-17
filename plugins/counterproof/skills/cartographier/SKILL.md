---
name: cartographier
description: Map every journey of the application end to end, role by role, screen by screen, move by move, until 100 % of the cases are covered by a real test. Use for "map the cases", "is the whole user journey sound", "list the e2e cases", "which buttons are not tested", "unvalidated paths". Reads the product code without writing it, writes the JSON case map outside the repository, has background breakers look for the cases it forgets, judges the coverage, then cuts the gaps into one livrer task list, one lot per journey. Writes no test and no product code.
argument-hint: "[area or role]"
---

# cartographier

You draw up the journey map: each role, on each screen, in front of each move it is or is not allowed to make, with what the product must return. The counterproof rules of the session context, the repository's `CLAUDE.md` and its `.claude/livrer.md` apply. You write neither tests nor product code: the only file you write is the map, outside the repository, in the task list folder `.claude/livrer.md` sets, otherwise `<parent folder of the repository>/<repository name>-parcours.cas.json`. An open map is taken up, not recreated.

## State at launch

Read it first: `git rev-parse --short HEAD`, `git status --short`, and the `*.cas.json` maps in the repository's parent folder.

## 1. Inventory the surface, by command

Each entry carries its `file:line`, and each inventory its command with its count, never a memory. The inventories of one surface go out in the same response, one `git grep -n -e … -e …` per surface rather than one per form; a template over 300 lines is read by `offset` and `limit` around the lines that `grep -n` gave. The graph inventories first, `git grep` cross-checks it: each call to the gitnexus MCP carries `repo`, the repository root, on a fresh index (the graph line of the session context). A gap between the two counts is read before writing a case. Without GitNexus, `git grep` and the LSP tool inventory alone.

- **Roles**: each combination that changes a right (role × company type × profile), read in the source that holds it (enum, route guard, rights table).
- **Screens**: each front-end route, with its menu title and its guard.
- **Moves**: each active element of the screen, conditional states included: button, link, input field, form submit, menu, tab, upload, download. Inventory them with `git grep -n` of the framework's forms (`(click)`, `<button`, `routerLink`, `formControlName`, `(ngSubmit)`, `onClick`, `href`), then read each template: a button that only appears under a condition is inventoried with it.
- **Routes**: each back-end route a move calls, with its guard and its roles. `route_map` gives each route with the components that call it and the file that serves it; `context` on the handler gives the guard it goes through.
- **Existing e2e**: each e2e test title, and what it really plays (read, not inferred from the title).

## 2. Write the cases

```json
{
  "depot": "<repository name>",
  "roles": ["accountant · firm", "manager · company"],
  "ecrans": [{ "id": "E-record", "titre": "<menu title>", "source": "file:line",
               "gestes": [{ "id": "G-record-validate", "libelle": "Validate", "source": "file:line" }] }],
  "cas": [{ "id": "CAS-001", "role": "accountant · firm", "ecran": "E-record", "geste": "G-record-validate",
            "attendu": "autorise|refuse", "effet": "<the number, the refusal sentence or the visible move>",
            "source": "file:line", "origine": "lecture|breaker", "e2e": "<path> :: CAS-001 · <title>" }]
}
```

- Each role has a case on each move of each screen, allowed or refused. A case `geste: null, attendu: "refuse"` says the route guard closes the screen to this role; it covers all its moves, and its `source` is that guard.
- Beyond the nominal move, each move that writes gets its breaking cases: empty input, zero, negative, too long, wrong format or wrong field; double submit, going back, reload while typing, two tabs, expired session; another record's or another tenant's identifier in the URL. The `effet` says what the product must return; a crash is never an effect.
- `e2e` only names a test that was read, that plays this role, this move and this effect, and whose title carries the case identifier; otherwise `null`.
- What the screen returns is not decided here: an `attendu` that the code and its tests do not settle goes out through `AskUserQuestion`, up to four questions per call, recommendation first.

## 3. Breakers in journey mode

As soon as a role's map is written, an `Agent(subagent_type: "counterproof:breaker")` runs in the background, in journey mode, with the map's path, this role and its screens; you go on with the next role while it works. Each case of its `absorption.tests` enters the map, `origine: "breaker"`, and its `questions` go out in a single `AskUserQuestion`. A role is rerun on what it added until a pass with no new case; at the third pass that still finds some, the class of remaining cases goes to the human through `AskUserQuestion`, and each case the answer settles enters the map, without a new pass.

## 4. Judge the coverage

`node ${CLAUDE_PLUGIN_ROOT}/skills/cartographier/scripts/couverture.mjs <map>`, run from the repository root or its parent folder, returns `COUVERT` (exit 0) or each gap: a role with no case on a move, a case with no e2e, an e2e that is missing or whose title does not carry the case, an unknown reference, then `coverage: n/m cases`. That output, copied, is the report's measurement.

## 5. Cut the gaps into one livrer task list

The cases with no e2e go into a single `counterproof:livrer` request, one lot per journey and per mode, with no cap on cases:

- a `refactor` lot, `journey <screen> (CAS-…)`, when the product already returns the `attendu`: the e2e freezes what exists;
- a `bug` lot, `<symptom> (CAS-…)`, when it does not: crash, refusal with no cause, value stored in the wrong place, move allowed that had to be refused.

Each test livrer writes carries the case identifier in its title, and the map receives its `e2e`. The map lives until `COUVERT`.

## Report

```text
Map      : <path> · <r> roles · <e> screens · <g> moves · <n> cases (<b> from the breaker)
Counted  : <command → count> for each surface
Coverage : <output of couverture.mjs> · EXIT=<n>
Gaps     : <CAS-… · what breaks, file:line> | none
Batches  : <refactor|bug: … (CAS-…)> in the order livrer takes them
```
