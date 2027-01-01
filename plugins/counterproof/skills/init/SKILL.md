---
name: init
description: Set up counterproof in a repository, or check that its setup still matches the code. Use for "init counterproof", "set up the plugin here", "/counterproof:init", "/counterproof:init --verifier", or when the session start says the repository has no `.claude/counterproof.json`. Detects the stack, writes the versioned profile `.claude/counterproof.json` and `.claude/livrer.md`, proves every command once, offers GitNexus. Never writes product code.
---

# init

`PROFIL` means `CLAUDE_PLUGIN_DATA="${CLAUDE_PLUGIN_DATA}" node ${CLAUDE_PLUGIN_ROOT}/skills/init/scripts/profil.mjs <repository root>`.

With `--verifier`, run `PROFIL --verifier` and stop there: `DERIVE=0` means the profile still matches the repository; otherwise fix each line listed with a dash in `.claude/counterproof.json` or `.claude/livrer.md`, then run it again until `DERIVE=0`. An `architecture:` line without a dash is not a drift: tell the human what the repository lacks.

## 1. Detect

Run `PROFIL`. It prints the proposed `{ "profil": … }`: the versioned profile first, then the one this machine kept for the repository, then what detection guesses (package manager, test runner, linter, typecheck, long passages, compose). Read the repository's `package.json` scripts, `CLAUDE.md`, CI workflows and git hooks to complete or correct it. The fields the guards read:

| Field | Meaning |
|---|---|
| `cible` | The targeted commands, with `<fichiers>` or `<paquet>` placeholders, quoted in every refusal of a full suite. |
| `typecheck` | The typecheck through the repository's own scripts and tsconfig. |
| `architecture` | The command that refuses a forbidden import, runnable as is, without backticks or placeholders: `livrer`'s judge plays it once per lot, when every case is green. |
| `durees` | `[{ commande, secondes }]`: the last duration of each command, measured by `vitesse.mjs` on the machine that ran it; the next measure of the same command shows before and after. |
| `scriptsCibles` | `test*`, `lint*` or `e2e*` scripts that stay allowed outside a commit because they are targeted or long passages. |
| `docker` | `{ prefixe, compose }`: the only containers and images the guard lets you touch, and the compose commands to use. |
| `migrations` | `{ dossier, scripts }`: scripts that count migrations from the git index. |
| `arbrePartage` | `true` when several sessions share one working tree. |
| `baseParSession` | `true` when each session has its own database. |
| `arrierePlanBorne` | `true` to refuse `run_in_background` for commands that fit under 600 s. |
| `strykerEnPause` | `true` while mutation testing needs a named request. |
| `passagesExclusifs` | A process name that marks a passage two sessions must not run at once. |

Leave out a field the repository has no use for. A product question (who shares the tree, whether mutation testing waits for a request) goes through `AskUserQuestion`, recommendation first.

## 2. Prove

Run every command of `cible` and `typecheck` once on one real file of the repository, and `architecture` as is, in the foreground. A command that fails for a reason other than a red test is corrected before it is written down.

When detection finds no `architecture` in a JavaScript or TypeScript repository, propose import rules through `AskUserQuestion`, as adding them installs `dependency-cruiser`:

- three to five rules, each read in the repository's own structure and named after what it protects: no import cycle, the domain never imports the framework or the database, a feature never imports another feature's inside, the front end never imports the back end;
- if accepted, `dependency-cruiser` as a dev dependency, the rules at severity `error` in `.dependency-cruiser.cjs`, and a script `architecture` that runs `depcruise` on the source folders;
- violations that already exist go in the baseline (`depcruise-baseline`, then `--ignore-known`): the count is told to the human, and no new one passes;
- each rule is seen red once on a forbidden import, removed afterwards.

Then time the loop. Every command of `cible` with its files, `typecheck`, `architecture`, the build and the full suite, one after the other, under the machine's lock where `lockf` exists:

`lockf -k /tmp/counterproof.suites.lock node ${CLAUDE_PLUGIN_ROOT}/skills/init/scripts/vitesse.mjs "<command>" "<command>"`

It prints one line per command as soon as it ends (`secondes`, `exit`, and `avant` when the profile already carries its duration), then `durees`, to merge into the profile's `durees` by `commande`: a command this run did not play, or that ended red, keeps its line. Beyond 600 s in all, run it in the background. Then `vitesse.mjs --accelerations` prints what the repository's versions allow, each with its risk and its source: show them next to the slowest commands through `AskUserQuestion`, apply only what the human accepts, and measure again. An acceleration that turns a green command red is withdrawn.

## 3. Write

- `.claude/counterproof.json`: `{ "profil": … }` with the proven commands, through Write.
- `.claude/livrer.md`, if absent: the sections `## Open`, `## Case loop` (the targeted command, `{test}` standing for the case's test file), `## Final pass and breaker` (what the repository's gates, CLAUDE.md and CI require), `## Commit and long passages` (the full suite exactly as the pre-push or CI runs it), and the task list folder if the repository keeps one. Each line is a fact of this repository, never a copy of the plugin rules.
- `PROFIL --verifier` must print `DERIVE=0`.

## 4. GitNexus

GitNexus gives the code graph that `livrer` searches by meaning. It is optional and licensed PolyForm Noncommercial 1.0.0: commercial use needs a license from its authors. Ask with `AskUserQuestion` whether to install it, naming the license. If yes:

- `npm install -g gitnexus`, then `gitnexus analyze --index-only --drop-embeddings --force` in the background, its duration announced: the plugin's hooks then keep it fresh with the same command.
- A `.gitnexusignore` that keeps tests, fixtures and generated files indexed when the repository's `.gitignore` hides them.
- Delete the `gitnexus-*` skill copies under `.claude/skills/` of the repository: the MCP server's own guidance replaces them.

The judges `formes.mjs` and `sans-lecteur.mjs` need the MIT parsers: `npm install -g tree-sitter tree-sitter-typescript tree-sitter-javascript tree-sitter-python tree-sitter-php`, unless GitNexus already brings them.

## 5. Unused servers and skills

`node ${CLAUDE_PLUGIN_ROOT}/skills/init/scripts/usage.mjs <repository root>` names the MCP servers and skill groups announced in this repository's sessions and never called there: each one weighs on every call. Show the human the list with the number of sessions, and how to cut what they do not need here; never cut it yourself, and never in the user's global settings:

- a server, a claude.ai connector or a plugin's server: `/mcp`, disabled for this project on this machine;
- a personal skill: `"skillOverrides": { "<name>": "off" }` in `.claude/settings.local.json`;
- a plugin's skills: `/plugin`.

A few sessions prove little: say so under ten.

## 6. Report

The files written, the unused servers and skills, the output of each proven command with its exit code and its duration, `DERIVE=0`, and the GitNexus index status. Nothing is committed unless the human asks.
