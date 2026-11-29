# Map, cut, loop

## Map — set the bounds

1. Fresh GitNexus index: the graph line the session context gives; when it is behind, its command runs in the background without asking; when there is none, `gitnexus analyze --index-only --embeddings 0` (no cap: beyond 50,000 nodes the default cap skips embeddings), after a `.gitnexusignore` that brings back what GitNexus drops by default and the repository tracks: `!fixtures/`, `!__tests__/`, `!__mocks__/`, `!cache/`, `!build/`, `!*.generated.*`. Every call to the gitnexus MCP carries `repo`, the repository root. Only when the session context has no graph line, because GitNexus is not installed, do `git grep` and the LSP tool replace the graph.
2. **Roots**: one `context` to locate, one `impact` per root to modify, read at `direct`.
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
    "etat": "todo|rouge|vert|bloque", "sha_test": null, "avant": null, "preuve": null,
    "contre_preuve": null, "breaker": null
  }],
  "final": { "commandes": [], "audit": null, "breaker": null, "passes": 0 }
}
```

- Each step can turn green on its own; otherwise the cut is wrong. A step that only crosses one technical layer is not a behaviour.
- Two steps never freeze the same test file: `sha_test` is that of the whole file. A case added after a counterexample goes into a test file of its own.
- Removing a column or a table lives in the step that repairs all its readers.
- The step's `risques` repeat those of the contract it touches (`MONEY`, `SECURITY`, `TENANT`, `AUDIT`, `PERSISTENCE`, `EXTERNAL`). The judge requires, for `MONEY`, a property test in `proprietes`, and for `MONEY`, `SECURITY` or `TENANT`, a breaker CLEAR on the step's fingerprint.

## Loop — one step at a time

`S(n+1)` does not start before `S(n)` carries its evidence. The breaker of a risky step runs in the background while the next step moves on. Background work never closes the turn: the next step, the map or the audit reads move on, and waiting alone goes through `Yield`.

1. **Write the test.** It speaks product: it mounts the screen, calls the use case, plays the route. No file shape, no counter, no convention. Its name carries `ref`. Each example of its `must` in the contract, the confirmation's `a_graver` included, is one of its cases. A public function the step creates also gets its small spec, listed in `carte.tests`, which calls it on its edge cases. A refusal is engraved by its whole sentence, after the accepted edge case; a text assertion is limited to its region; an asserted absence comes with a presence.
2. **Run `cmd`** and require the right red: a business assertion. Import, compilation, fixture or timeout are not a red (a new module goes through an exported skeleton that returns a neutral value). Expected values come from the fixture or the judge, never from mental arithmetic. A green from the start in `feature` or `bug` signals a wrong cut; when the code came before the test, undo the line, see the red, put it back. In `refactor`, the test freezes what exists and it is green.
3. **Freeze the step**: format, lint the test, list in `prod` every file the step will create or modify (a new module already exists as its exported skeleton: outside `refactor`, the freeze refuses a missing file), then `ETAT <task list> --gel Sn`, which writes `sha_test` and snapshots in `avant` the production as it is before the step. A file added to `prod` later requires freezing again.
4. **The smallest production code** that turns the test green, then lint only the step's `prod` files: a formatter or a `--fix` that touches the test makes it move since its freeze. Neither the step's test nor the threshold or inventory of a neighbouring test moves.
5. **Run `cmd` again**: the judge refuses a test that moved since its freeze, which sends you back to 1.
6. **Counter-proof**: `ETAT <task list> --contre-preuve Sn` puts the step's `prod` files back to their `avant` state, replays `cmd`, restores, and writes `contre_preuve` with the cause read in the log. It does not depend on git. Outside `refactor`, a loading red (`SyntaxError`, `ReferenceError`, missing export, call to a missing import binding, module not found, `error TS`) is refused: the skeleton does not hold, back to 3. A runtime `TypeError` is not a loading failure: it passes as an unknown cause. An assertion red passes. A red of unknown cause also passes, but it is written `cause: "inconnue"`: check in the log that it really comes from the rule's assertion, and the breaker looks at it. In `feature` and `bug`, the test must fail without the step's code; if it passes, it proves something other than the rule: back to 1. In `refactor`, it must pass on the base. The counter-proof modifies the tree for the time of a targeted test: on a shared tree, it touches only the step's files.
7. **Risky step**:
   - `MONEY`: a property test (fast-check, Hypothesis…) in `proprietes` attacks bounds, zero, negatives, rounding and sums that must cross-check, seen red like the step's test;
   - `MONEY`, `SECURITY`, `TENANT`: `ETAT --empreinte Sn`, then `Agent(subagent_type: "counterproof:breaker")`, running in the background, in step mode, with the step, its files, its diff and this fingerprint. Its `CLEAR` is written into `step.breaker = { status, empreinte }`; each test of its `absorption.tests`, occurrences included, becomes a step, and its `questions` go out in a single `AskUserQuestion`.
8. **`etat: "vert"` and `preuve`**, written in the turn that ran the command. The same `cmd` carries the before and the after: `<cmd>: ROUGE before the code, EXIT=<n≠0> on <assertion> · CONTRE-PREUVE EXIT=<n> (<cause>) · VERT after the code, EXIT=0, n passed · <log>`; in `refactor`, `<cmd>: FIGÉ before the code, EXIT=0 · CONTRE-PREUVE EXIT=0 · VERT after the code, EXIT=0, n passed · <log>`.

Minimal code that contradicts a `must` already green reveals an ambiguous contract: back to scoping.
