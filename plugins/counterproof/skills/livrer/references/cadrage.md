# Scope — brainstorm, then contract, decided only once

## Read before asking

Read in full, for the area touched, the code, its tests and the judges the `CLAUDE.md` names. A question or a block raised without reading the judge is wrong. Before "fixing" an inconsistency, look for the test that engraves it: a test that requires the current state IS the arbitration, except a silent no-op or a test whose function has no production caller.

- A document settles nothing: only the code is the evidence. A document that contradicts it is deleted in the batch, not quoted.
- Production or staging data you do not read is not assumed: give the human, inline, the read-only SQL query that measures it, then wait for its result before the contract.

## The contract

The contract is the task list itself: `objectif` (the goal in one sentence), `fini_quand` (the end criterion), and the `cas`. Each case is a **rule** that is observable, decidable, testable, written in the screen's vocabulary, with its examples `input → exact output` and its counterexamples `input → what must never come out`. Its `id` carries the product reference, which the test title keeps: `it("DEC-018 · clearing a filled field means zero", ...)`.

- What can be derived is neither entered nor stored: look for the source that derives it; the server computes it on read and the screen displays it; what only the screen knows (a filter, an open panel) is a computed value, never a watcher that copies. When a measurement requires storing it, the database derives it (a generated column or a view). A frozen copy of a past fact (price paid, invoice, consent) is history, not a duplicate: nothing updates it.
- A state the product must not allow is **locked** in the database (unique, check, foreign key), not migrated; a form validation alone protects neither an import nor two writes at once. A migration invents no value.
- Every personal data item the batch stores has a purpose, a duration and the automatic purge that applies it, or the legal obligation that keeps it. A duration nothing settles is a question for the human.
- `cadrage.risques` (`MONEY`, `TENANT`, `AUDIT`, `SECURITY`, `PERSISTENCE`, `EXTERNAL`): each one is proven or refuted by `file:line`; one that nothing refutes goes into the `risques` of the case that carries it. A route, a resource or a file that is read carries at least `SECURITY`.

## Feature and bug: hard barrier

No test and no code until `cadrage.valide` and `cadrage.critique` are written in the task list; the judge and the resumption enforce it. The contract of a bug is the expected behaviour, reproduced at the value the human saw — that wrong value is the case's first counterexample — and searched as a class across the whole application.

The notes the human adds to an answer are part of the answer and override the chosen option: they are copied word for word with it.

1. **Brainstorm, in blocks of up to four questions** (for a bug, only what stays open after reproduction). The first block restates the goal, carries the recommended proposal and asks the end criterion ("done when"), unless the request already states them. Before each block, look for what may already settle its questions: the code and its tests, the repository's judge, and on the web the practice of the trade or of the screen when it matters. What reading settles is not asked. Then one `AskUserQuestion` with up to four product questions, fewer when fewer stay open, each with two or three variants, recommendation first; a screen question carries, on each option, an ASCII `preview` of the screen: fields, what is entered, what is derived and from where, the move. Where the tool refuses `preview` (label and description only), the screen goes in the `description` of each option, and the question is asked again at once without `preview`. Each block's answers feed the next block, as many blocks as understanding needs. The brainstorm stops when nothing open changes a number, a refusal or a move any more; each answer, quoted and dated, goes into `cadrage.brainstorm`.
   A `feature` lot that changes a screen says which in `"ecran"`: `nouveau`, `refonte` or `correction`; a `bug` or a `refactor` is a `correction` unless it says otherwise. For `nouveau` and `refonte`, the skill `design` runs here: two or three opposed directions shown as images, the human's choice recorded in the lot as `directions` and `choix`. The judge freezes nothing without them.
2. **The contract presented**: the objective, the end criterion, and each case as its rule with its examples and counterexamples, on one screen page, then an `AskUserQuestion` "Validate this contract" (validate / correct). The human's answer, quoted and dated, goes into `cadrage.valide`. A contract that the human's message states and validates itself is quoted as is, without a new question.
3. **The critique**: `Agent(subagent_type: "counterproof:breaker")` in contract mode, with the validated contract, the screen and the data touched. The breaker returns, with its counterexamples, the complete set of cases that absorbs them all (`absorption.cas`) and the `questions` it cannot settle. Copy `absorption.cas` as is into `cas`, ask all the `questions` in a single `AskUserQuestion`, its recommendation first, and take the written addition for the chosen answer, then a single confirmation pass (`confirmation`, the rewritten cases, the counterexamples of the first pass), sent by `SendMessage` to the breaker of the first pass, which keeps its reading; a new `Agent` only if it no longer answers. Its `CLEAR` may carry `a_graver`: those examples are added to their case. A confirmation pass in `COUNTEREXAMPLE` is not replayed: the class of remaining counterexamples goes to the human through `AskUserQuestion`, and what the answer settles enters the cases. `cadrage.critique` copies the returned status, `{ "status": "CLEAR" }`, or, after the confirmation only, `{ "status": "COUNTEREXAMPLE", "passes": 2, "arbitrage": "<human, date: \"their answer\">" }`; the answer to the first pass's `questions` is never an arbitration, and a `CLEAR` is never written without the breaker.

Before the critique, check yourself the invariants it attacks:

- every input changes a number, a refusal or a visible move (a break that changes no hour is a contract defect);
- nothing derivable is entered or stored;
- each personal data item stored has its purpose, its duration and its purge, or its legal obligation;
- a setting exists in one place only;
- one fact is named by a single word across the whole product;
- no screen dimension is fixed in `px`;
- each refusal names its cause and the move that lifts it; with no possible move, no block.

## Refactor

No validation barrier: the contract is the frozen visible behaviour, each case a rule of what exists with its examples. What stays open after reading goes out through `AskUserQuestion`, up to four questions per call, before cutting.
