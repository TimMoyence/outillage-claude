# Map, cut, loop

## Map — set the bounds

1. Fresh GitNexus index: the graph line the session context gives; when it is behind, the plugin's hooks have launched the refresh (at the session start and after any shell command that moves HEAD), and a graph verdict on a recent symbol waits for its journal to end on `[counterproof] EXIT=0`; when there is none, `gitnexus analyze --index-only --drop-embeddings` (embeddings cost ten times the graph on a 400,000-node repository, and `query` ranks without them), after a `.gitnexusignore` that brings back what GitNexus drops by default and the repository tracks: `!fixtures/`, `!__tests__/`, `!__mocks__/`, `!cache/`, `!build/`, `!*.generated.*`. Every call to the gitnexus MCP carries `repo`, the repository root. Only when the session context has no graph line, because GitNexus is not installed, do `git grep` and the LSP tool replace the graph.
2. **Roots**: one `context` to locate, one `impact` per root to modify, read at `direct`; the calls of every root go out in the same response, and so do the searches of steps 3 to 5.
3. **What exists**: before writing a component, a computation, a port or a fake, look for the existing one by meaning, not only by name: the graph's `query` first, then `git grep -n -w` of the concept, of the label, of the `aria-label`, and the shape measure of the final pass. Found, it is reused with its guard; copied once, it is extracted.
4. **Writers and consumers** of each data item or component touched: each one enters the batch.
5. **Removal or renaming**: `findReferences` of the LSP tool, then `git grep -n -w <name>` and every old literal value; never cut short by `head`.
6. `risk: UNKNOWN`, zero callers, or a type, a component, a hook, an injection: `findReferences` of the LSP tool settles it, after a `hover` at the same point, because cold its first answer stops at the files already open. Without LSP, `grep` cross-checks before concluding.
7. **Starting state**: `git status --short`, the reds present in `base.rouges_connus`, each becoming a step, a neighbour's included: its file is re-read just before editing.

## Cut — the JSON task list

**One task list per session**, a file whose name ends in `.tasklist.json`: the hooks and the judge recognise no other. It lives in the folder `.claude/livrer.md` sets, as `<slug>.tasklist.json`, otherwise in `<parent folder of the repository>/<repository name>-<slug>.tasklist.json`, outside the repository. What is not in it does not exist. A resumption takes up the open task list the session context names instead of creating another. One line = **one observable behaviour** = one complete cycle; three to eight steps for a small feature, beyond fifteen or so you split.

```json
{
  "lot": "slug", "depot": "<repository name>", "mode": "feature|bug|refactor",
  "contrat": { "references": [], "must": [], "must_not": [], "risques": [], "brainstorm": [], "valide": null, "critique": null },
  "carte": { "racines": [], "direct": [], "prod": [], "tests": [] },
  "base": { "sha": "", "rouges_connus": [] },
  "steps": [{
    "id": "S1", "must": "", "ref": "", "risques": [],
    "test": "<test path> :: <title>",
    "proprietes": null,
    "prod": ["<path>"],
    "cmd": "<targeted command from .claude/livrer.md>",
    "etat": "todo|rouge|vert|bloque", "sha_test": null, "avant": null, "vu_au_gel": null, "preuve": null
  }],
  "final": { "commandes": [], "audit": null, "breaker": null, "passes": 0 }
}
```

- Each step can turn green on its own; otherwise the cut is wrong. A step that only crosses one technical layer is not a behaviour.
- Two steps never freeze the same test file: `sha_test` is that of the whole file. A case added after a counterexample goes into a test file of its own.
- Removing a column or a table lives in the step that repairs all its readers.
- The step's `risques` repeat those of the contract it touches (`MONEY`, `SECURITY`, `TENANT`, `AUDIT`, `PERSISTENCE`, `EXTERNAL`). The judge requires, for `MONEY`, a property test in `proprietes`; the final breaker opens its attack on these risks.

## Loop — every test, then the code

Test-driven over the whole task list: every test is written and seen red before the first line of production code, then the smallest code turns them all green. No breaker runs in between: the final breaker attacks the whole diff once every step is green (`passe-finale.md`). Background work never stops the work it does not block: the next test, the map or the audit reads move on. When nothing is left but its result, end the turn by naming what runs (the breaker, the suite chained to the commit), never by a `sleep`: its notification brings you back, and the end-of-turn guard lets that turn through.

1. **Write every test**, step by step in the task list's order. A test speaks product: it mounts the screen, calls the use case, plays the route. No file shape, no counter, no convention. Its name carries `ref`. Each example of its `must` in the contract, the confirmation's `a_graver` and the cases the contract breaker raised included, is one of its cases. A public function the batch creates also gets its small spec, listed in `carte.tests`, which calls it on its edge cases. A refusal is engraved by its whole sentence, after the accepted edge case; a text assertion is limited to its region; an asserted absence comes with a presence. Expected values come from the fixture or the judge, never from mental arithmetic. A new module the tests import exists as its exported skeleton returning a neutral value, so that the red is the rule's, not a loading failure.
2. **Freeze every step**: the test files pass, before their freeze, every check that will read them before the commit: formatter, lint (title length included), typecheck (`tsc`, `vue-tsc`, `mypy`), and the repository's gates in `.claude/livrer.md` that read tests (duplication, unused exports); a shared fixture is extracted now, not after. Each fix after the freeze moves the test, and the judge refuses it. Then list in `prod` every file the step will create or modify, and `ETAT <task list> --gel Sn`. The judge plays `cmd` itself on the tree as it stands, before any code, and freezes only on the expected result, which it writes in `vu_au_gel` with `sha_test` and the production as it is before the code (`avant`):
   - `feature` and `bug`: an assertion red. A green is refused: the test proves nothing, the cut or the test is wrong, back to 1. A loading red (`SyntaxError`, `ReferenceError`, missing export, call to a missing import binding, module not found, `error TS`) is refused: the skeleton does not hold. A runtime `TypeError` is not a loading failure: it passes as an unknown cause. A red of unknown cause passes, written `cause: "inconnue"`: check in its log that it really comes from the rule's assertion, and the breaker looks at it.
   - `refactor`: a green, because the test freezes what exists.
   - A refused freeze, a missing `cmd` or a command cut by a signal writes nothing. A file added to `prod` later requires freezing again, before its code.
3. **The smallest production code** that turns every test green, deletions included, then lint only the `prod` files: a formatter or a `--fix` that touches a test makes it move since its freeze. No test, threshold or inventory moves.
4. **Run each `cmd`**: the judge refuses a test that moved since its freeze, and a `cmd` changed since its freeze. A red sends you back to the code, never to the test. A test that had to move all the same (a check, a neighbour, an expected value proven wrong by the fixture or the judge) goes through `ETAT <task list> --regel Sn`, never through a question to the human: the judge alone decides whether it still fails before the code.
5. **`MONEY` step**: its property test (fast-check, Hypothesis…) in `proprietes` attacks bounds, zero, negatives, rounding and sums that must cross-check. `cmd` plays it with the step's test, so the freeze sees it red too.
6. **`etat: "vert"` and `preuve`**, written in the turn that ran the command: `<cmd>: ROUGE at the freeze, EXIT=<n≠0> on <assertion> · VERT after the code, EXIT=0, n passed · <log>`; in `refactor`, `<cmd>: FIGÉ at the freeze, EXIT=0 · VERT after the code, EXIT=0, n passed · <log>`.

Production code is never removed and put back to see a red again: the only red that counts is the one the judge saw at the freeze. When the code came before its test, the behaviour already exists: the step is cut again around a test that fails on the current tree.

Minimal code that contradicts a `must` already green reveals an ambiguous contract: back to scoping.
