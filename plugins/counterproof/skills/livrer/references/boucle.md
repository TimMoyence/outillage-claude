# Map, cut, loop

## Map — set the bounds

1. Fresh GitNexus index: the graph line the session context gives; when it is behind, the plugin's hooks have launched the refresh (at the session start and after any shell command that moves HEAD), and a graph verdict on a recent symbol waits for its journal to end on `[counterproof] EXIT=0`; when there is none, `gitnexus analyze --index-only --drop-embeddings` (embeddings cost ten times the graph on a 400,000-node repository, and `query` ranks without them), after a `.gitnexusignore` that brings back what GitNexus drops by default and the repository tracks: `!fixtures/`, `!__tests__/`, `!__mocks__/`, `!cache/`, `!build/`, `!*.generated.*`. Every call to the gitnexus MCP carries `repo`, the repository root. Only when the session context has no graph line, because GitNexus is not installed, do `git grep` and the LSP tool replace the graph.
2. **Roots**: one `context` to locate, one `impact` per root to modify, read at `direct`; the calls of every root go out in the same response, and so do the searches of steps 3 to 5.
3. **What exists**: before writing a component, a computation, a port or a fake, look for the existing one by meaning, not only by name: the graph's `query` first, then `git grep -n -w` of the concept, of the label, of the `aria-label`, and the shape measure of the final pass. Found, it is reused with its guard; a second copy of the same rule is extracted.
4. **Writers and consumers** of each data item or component touched: each one enters the batch.
5. **Removal or renaming**: `findReferences` of the LSP tool, then `git grep -n -w <name>` and every old literal value; never cut short by `head`.
6. `risk: UNKNOWN`, zero callers, or a type, a component, a hook, an injection: `findReferences` of the LSP tool settles it, after a `hover` at the same point, because cold its first answer stops at the files already open. Without LSP, `grep` cross-checks before concluding.
7. **Starting state**: `git status --short` and the reds present at the start, each becoming a case, a neighbour's included: its file is re-read just before editing.

## Write the cases — the JSON task list

**One task list per session**, a file whose name ends in `.tasklist.json`: the hooks and the judge recognise no other. It lives in the folder `.claude/livrer.md` sets, as `<slug>.tasklist.json`, otherwise in `<parent folder of the repository>/<repository name>-<slug>.tasklist.json`, outside the repository. What is not in it does not exist. A resumption takes up the open task list the session context names instead of creating another. It reads as a contract: an objective, an end criterion, and the whole request cut into **ordered lots**, each a step that delivers something on its own, made of **one case per observable rule**. No cap: the whole request goes into the one task list, so nothing is left for later; a request too large for one step gets more lots, never a second task list.

```json
{
  "depot": "<repository name>",
  "objectif": "The hours sold are right.",
  "fini_quand": "9 h–12 h then 14 h–19 h sells 8 h, and Saturday morning sells 4 h.",
  "cadrage": { "references": [], "risques": [], "brainstorm": [], "valide": null, "critique": null },
  "cmd": "node --test {test}",
  "lots": [{
    "lot": "pause", "mode": "feature|bug|refactor",
    "objectif": "The lunch break comes off the hours sold.",
    "fichiers": ["src/heures.mjs"],
    "specs": [],
    "cas": [{
      "id": "PAU-1",
      "regle": "The lunch break does not count in the hours sold.",
      "exemples": ["9 h–12 h then 14 h–19 h → 8 h"],
      "contre_exemples": ["9 h–12 h then 14 h–19 h → never 10 h"],
      "test": "test/pause.test.mjs :: PAU-1 · the break does not count",
      "risques": [], "proprietes": null,
      "etat": "todo"
    }],
    "audit": null
  }, {
    "lot": "samedi", "mode": "feature", "objectif": "Saturday morning sells four hours.", "fichiers": ["src/samedi.mjs"], "cas": ["…"], "audit": null
  }]
}
```

- **`lots`**: in the order they are delivered. A lot's name scopes its commit and its cases' ids are unique across the task list. The contract (`cadrage`) covers the whole task list and is criticised once; each lot then runs the whole cycle — every test frozen, the code, `--vert`, audit, breaker on its diff, `--commit` — and only then does the next one open: the judge refuses a case of a lot to come.

- **`regle`**: one sentence, observable, decidable, in the screen's words. Its `id` carries the product reference and goes into the test's title.
- **`exemples`**: `input → exact output` (the value, or the refusal with its whole sentence). **`contre_exemples`**: `input → what must never come out` — the wrong value the bug gave, the neighbouring case the rule must not swallow. A feature or a bug needs both; a `refactor` needs examples of what exists. Each one becomes an assertion of the case's test.
- **`cmd`**: the targeted command of `.claude/livrer.md`, `{test}` standing for the case's test file; a case whose command differs carries its own `cmd`. **`fichiers`**: every production file the lot creates or modifies, listed before its first freeze. **`specs`**: the small specs of the public functions the lot creates.
- `etat` is written by the judge, never by hand.
- A lot whose `fichiers` name a screen carries `ecran` (`cadrage.md`), with `directions` and `choix` when it is `nouveau` or `refonte`; its `captures` and `grille` come in the final pass.
- Each case can turn green on its own; otherwise the cut is wrong. A case that only crosses one technical layer is not a behaviour.
- Two cases never freeze the same test file: the judge fingerprints the whole file. A case added after a counterexample goes into a test file of its own.
- Removing a column or a table lives in the case that repairs all its readers.
- A case's `risques` repeat those of the contract it touches (`MONEY`, `SECURITY`, `TENANT`, `AUDIT`, `PERSISTENCE`, `EXTERNAL`). The judge requires, for `MONEY`, a property test in `proprietes`; the final breaker opens its attack on these risks.

## Loop — every test, then the code

Test-driven lot by lot: every test of the open lot is written and seen red before its first line of production code, then the smallest code turns them all green. No breaker runs between cases: the lot's breaker attacks its whole diff once every case is green (`passe-finale.md`). `ETAT <task list> --prochaine` is the follow-up: the open lot and its next step, one line per lot (closed and its commit, open with its green cases, to come with its case count). Background work never stops the work it does not block: the next test, the map or the audit reads move on. When nothing is left but its result, end the turn by naming what runs (the breaker, the push and its pre-push), never by a `sleep`: its notification brings you back, and the end-of-turn guard lets that turn through.

1. **Write every test** of the open lot, case by case in its order. A test speaks product: it mounts the screen, calls the use case, plays the route. No file shape, no counter, no convention. Its title carries the case's `id`. Each example and counterexample of the case, the confirmation's `a_graver` included, is one of its assertions. A public function the batch creates also gets its small spec, listed in `specs`, which calls it on its edge cases. A refusal is engraved by its whole sentence, after the accepted edge case; a text assertion is limited to its region; an asserted absence comes with a presence. Expected values come from the fixture or the judge, never from mental arithmetic. A new module the tests import exists as its exported skeleton returning a neutral value, so that the red is the rule's, not a loading failure.
2. **Freeze every case**: the test files pass, before their freeze, every check that will read them before the commit: formatter, lint (title length included), typecheck (`tsc`, `vue-tsc`, `mypy`), and the repository's gates in `.claude/livrer.md` that read tests (duplication, unused exports); a shared fixture is extracted now, not after. Each fix after the freeze moves the test, and the judge refuses it. Then `ETAT <task list> --gel`, one call for every case. The judge plays each command on the tree as it stands, before any code, and freezes a case only on the expected result:
   - `feature` and `bug`: an assertion red. A green is refused: the test proves nothing, the case or the test is wrong, back to 1. A loading red (`SyntaxError`, `ReferenceError`, missing export, call to a missing import binding, module not found, `error TS`) is refused: the skeleton does not hold. A runtime `TypeError` is not a loading failure: it passes as an unknown cause. A red of unknown cause passes: check in its log that it really comes from the rule's assertion, and the breaker looks at it.
   - `refactor`: a green, because the test freezes what exists.
   - A refused freeze, a missing command or a command cut by a signal writes nothing for that case. A file added to `fichiers` later is replayed as it is then.
3. **The smallest production code** that turns every test green, deletions included, then lint only the `fichiers`: a formatter or a `--fix` that touches a test makes it move since its freeze. No test, threshold or inventory moves. Dependencies point toward the business rule: it imports no screen, route or serializer, and forms no cycle. No layer that only relays the framework, such as a repository around an ORM that already is one. The architecture the repository holds in its `CLAUDE.md` or its import rules prevails.
4. **`ETAT <task list> --vert`**: the judge replays each case and refuses a test or a command that moved since its freeze. A red sends you back to the code, never to the test. A test that had to move all the same (a check, a neighbour, an expected value proven wrong by the fixture or the judge) goes through `ETAT <task list> --regel <id>`, never through a question to the human: the judge alone decides whether it still fails before the code.
5. **`MONEY` case**: its property test (fast-check, Hypothesis…) in `proprietes` attacks bounds, zero, negatives, rounding and sums that must cross-check. The case's command plays it with the case's test, so the freeze sees it red too.

Production code is never removed and put back to see a red again: the only red that counts is the one the judge saw at the freeze. When the code came before its test, the behaviour already exists: the case is rewritten around a test that fails on the current tree.

Minimal code that contradicts a case already green reveals an ambiguous contract: back to scoping.
