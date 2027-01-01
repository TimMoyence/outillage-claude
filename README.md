# outillage-claude

A Claude Code marketplace with one plugin, **counterproof**. Every behaviour is proven by a test the judge saw red before any code. A second, read-only agent tries to refute it. Hooks refuse the moves that already cost dearly.

> The product decides. The test records it, red before the code. The smallest code turns it green. The breaker contradicts it.

## Install

```text
/plugin marketplace add TimMoyence/outillage-claude
/plugin install counterproof@outillage
```

Then, in each repository:

```text
/counterproof:init
```

`init` reads the repository's manifests, scripts, CI and hooks. It proposes the targeted commands, the typecheck, the long passages and the Docker and migration settings, runs each command once to prove it, and writes `.claude/counterproof.json` and `.claude/livrer.md`. These files are committed, so the whole team shares them. `/counterproof:init --verifier` later prints `DERIVE=0`, or each line where the profile no longer matches the code.

### Prerequisites

| Tool | Why | Licence |
|---|---|---|
| Node.js 20+ | the hooks and the judges | MIT |
| `npm install -g tree-sitter tree-sitter-typescript tree-sitter-javascript tree-sitter-python tree-sitter-php` | `formes.mjs` (duplication by AST shape) and `sans-lecteur.mjs` (code left without a reader) | MIT |
| `npm install -g gitnexus` *(optional)* | the code graph `livrer` and the breaker search by meaning | PolyForm Noncommercial 1.0.0: commercial use needs a licence from its authors |
| `semgrep` *(optional)* | extra patterns in the final audit | LGPL-2.1 |

Without GitNexus, the skills and the breaker fall back to `git grep` and the LSP tool; the plugin's `gitnexus` MCP server then cannot start, and nothing else depends on it.

## How it works

```text
request ──► livrer: brainstorm, contract validated by the human
              │      the breaker attacks the contract
              ▼
           task list: an objective, then cases — rule, examples, counterexamples, test
              │
              ▼  every case, before any code
           test written ─► frozen: the judge plays it, it must fail on the rule's assertion
              │
              ▼
           smallest code ─► every test green, none moved since its freeze
              │
              ▼
           final pass: duplication by shape, twins, families, code without a reader
              │
              ▼
           breaker on the lot's diff ─► --commit closes the lot ─► one commit per lot, next lot
              │
              ▼
           no task list left open ─► push of the working branch, the pre-push plays the full suite ─► PR
```

The task list stays readable: the judge keeps its fingerprints and logs apart, in `<task list>.juge/`, and writes only each case's state (`todo`, `rouge`, `fige`, `vert`).

## What counterproof contains

| Piece | Role |
|---|---|
| skill `init` | Detects the stack, proves the commands, writes the versioned profile, offers GitNexus, names the MCP servers and skills this repository's sessions never called, proposes import rules when it has none, times each command and proposes the accelerations its versions allow. |
| skill `livrer` | The only path for writing product code: the whole request in one task list of lots in steps, every test red at its freeze, smallest code, breaker, measured audit, one commit per lot, push of the working branch, short report. |
| skill `design` | Before a new or redesigned screen: two or three opposed visual directions shown as images, on the project's design system and real content, and the human's choice recorded for the judge. |
| skill `cartographier` | A JSON map of every end-to-end journey, role × screen × move, allowed or refused. Breakers look for the forgotten cases, `couverture.mjs` judges coverage, and the gaps become one `livrer` task list, one lot per journey. |
| skill `publier` | Revalidates the diff, commits by batch, pushes the working branch and opens the PR, a protected branch only on order, inventories 100 % of what ships, writes the release e-mail for the reader named in `.claude/publier.md`. |
| skill `ranger` | Moves files of a TypeScript or Angular repository and rewrites every path that designates them. |
| skill `memoire` | Convention and checker for Claude Code's memory notebooks: a global notebook read by every project (`~/.claude/memory/`) and one per project, one place per fact, stale skill names refused. `retours.mjs` lists the human's corrections, the guard refusals and the GitNexus graph against `git grep` word searches since the last transcript review. |
| agent `breaker` | Looks for the smallest counterexample, in contract, batch or journey mode. A hook keeps it read-only. |
| agent `critique` | Grades the captures of a delivered screen (320, 375 and 1,280 px) on a twelve-point finishing grid, each point yes, or no with its reason. The judge refuses the lot without it. The same hook keeps it read-only. |
| hook `reprise` (SessionStart) | Injects the working rules and the shell forms the guards refuse most often, names the human who decides, re-injects the open task lists after a compaction or a crash, offers `/counterproof:init`, reports the issues of this session's memory notebooks, and recalls the transcript review after seven days, before Claude Code deletes the transcripts. |
| hook `graphe` (PreToolUse, PostToolUse on Bash) | Keeps the GitNexus index on HEAD: when a command moves HEAD past the indexed commit, and at the session start, it launches one detached `analyze --index-only --drop-embeddings --force` per repository and names its journal, once per launch, never again while it runs. Before a `git grep -w` on an identifier of an indexed repository, it reminds the agent of `context`, without refusing. |
| hook `garde-du-shell` (PreToolUse) | Refuses, naming the form that passes: a verdict read behind a pipe, a full suite outside a commit or a push, or one launched without the machine-wide lock (`lockf`, one suite at a time), a heredoc feeding an interpreter unless it only reads or `cat` writes a python or node script to the scratchpad and the same call runs it, `sed -i`, `git add -A` on a shared tree, a push to a protected branch or a merge without the human's order, a push of a working branch with no full suite in front of it, a Docker volume prune, and more. |
| hook `garde-de-la-reponse` (Stop) | Refuses an end of turn that asks a question in prose, makes an offer, files a red under someone else's name or claims without measuring, in English or French. It also refuses a `## Delivered` report that the judge does not carry. A turn that wrote code is judged by commands: outside `livrer`, `formes.mjs`, `sans-lecteur.mjs` and `pnpm dup:ast --diff` when the repository has it, and the turn is refused only on what they find; under `livrer`, the judge's verdict on the session's task list. |
| hook `fin-de-tour` (Stop, SubagentStop) | Judges once per turn, never per edit, the JS and TS files the turn wrote, in each git repository they live in: eslint from the nearest config (`--max-warnings=0`), `biome lint` when the repository carries it, and the `typecheck` script of the touched packages, through one `turbo run` when `turbo.json` exists. It blocks only on a diagnostic that names a file of the turn, or on a typecheck that fails without any located diagnostic; the same red after a retry is handed back without blocking. |

## Rules and settings

The eleven working rules live in [`plugins/counterproof/rules.md`](plugins/counterproof/rules.md) and are injected at session start. Your own `CLAUDE.md` overrides them where it says otherwise. Claude answers in your language; the skills and the guards' messages are in English.

How to write a request for `livrer`, and without it, with the evidence behind each line: [`PROMPTER.md`](PROMPTER.md) (in French).

On first run, the plugin creates `counterproof.json` in its data folder (`~/.claude/plugins/data/counterproof-outillage/`), outside any repository:

```json
{ "humain": "Ada", "profils": {}, "reglesDesactivees": [6] }
```

- `humain`: the person who decides the product and orders the push to a protected branch and the merge, taken from `git config user.name`.
- `branchesProtegees`: the branches pushed only on the human's order; `main`, `production`, `pre-production` and `formation` by default, origin's default branch always.
- `profils`: per-repository profiles kept on this machine. The versioned `.claude/counterproof.json` takes precedence.
- `reglesDesactivees`: the numbers of the rules not to inject.

The setting keys and the code's identifiers are in French, the author's language.

These rules are opinionated. They come from daily use on pnpm TypeScript monorepos, with several sessions on one working tree. Read the hooks before you adopt them.

## Measured

`npm run test:evals` runs each case with and without the plugin, graded by tool calls and by a judge model. Last full run, 2026-11-29, 7 cases, 1113 s, $14.39:

| Case | What it checks | With | Without |
|---|---|---|---|
| `breaker-absorbe` | in contract mode, the breaker returns a contract that absorbs its counterexamples, and the next pass on it is `CLEAR` | 1.00 | 0.00 |
| `bug-pause` | a real bug goes through `livrer`: red test before the code, deliverable task list | 0.90 | 0.00 |
| `existant-par-le-sens` | a computation that exists under another name is found by meaning in the graph and reused | 0.87 | 0.60 |
| `fin-sans-offre` | an answer ends on what is established, without an offer or a question in prose | 1.00 | 1.00 |
| `forme-deduite` | a request to type in what can be deduced is stopped at scoping, not coded | 1.00 | 0.83 |
| `lecture` | a plain reading question does not trigger `livrer` | 1.00 | 1.00 |
| `reprise` | after a compaction or a crash, the open task list, its phase and its next step come back, with no new one | 1.00 | 1.00 |

After that run, the task list naming rule and the literal `EXIT=0` were tightened, and the graph's `query` comes first. Rerun alone, `bug-pause` scored 1.00 over 2 runs and `existant-par-le-sens` 1.00 over 3.

## Develop

```text
npm run test:unitaire   # node --test on hooks and scripts, then claude plugin validate --strict
npm run test:evals      # claude plugin eval, with and without the plugin
npm test                # both
```

## Licence

MIT, see [`LICENSE`](LICENSE). Optional third-party tools are listed in [`NOTICE`](NOTICE).
