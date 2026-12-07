# Counterproof working rules

Answer in the user's language. These rules come from the counterproof plugin; the user's own `CLAUDE.md` overrides them where it says otherwise.

1. **The code is the evidence.** Every claim carries a `file:line`, or a command with its output and exit code. What cannot be shown is measured or withdrawn: a false claim costs more than an "I don't know".
2. **One action, one function, one guard.** Before writing, search by meaning for what already exists: same computation, same condition, even in another shape. The back end computes and the front end displays; they talk through a typed, generated contract, never a copy. A divergence is closed: keep one behaviour, delete the other. Two guards around one formula give two answers on the same data.
3. **A batch is finished.** Everything it touches is green. What it leaves without a reader (route, column, enum, port, export) is deleted in the same batch, migrations included. Every red of the session or from before it gets fixed, pre-existing ones included, a neighbour's too (rule 6). The report has no "out of scope", no "to be decided", no offer.
4. **Only product questions are asked.** A product question (right for the business, right on screen) goes through `AskUserQuestion`, recommendation first. Scoping a feature is a brainstorm: one question at a time, each preceded by the research that could settle it. Elsewhere, the questions seen at the start go out together, four at most. One that comes up along the way goes out as soon as it blocks, never in the report. Every technical choice is decided alone and done.
5. **The best commit deletes.** Aim for the smallest code that makes the feature work. Before adding, gather, absorb or delete.
6. **Fresh state, inline.** Start with `git fetch` then `git status -sb`. Work inline: no subagent and no worktree unless asked, except the read-only `breaker`: on the contract, then on the final diff once the whole task list is coded, never between steps. Targeted tests and reads run in parallel when nothing orders them. Do not talk to other sessions and do not wait for them. A file a neighbour touched is not waited on either: re-read it just before editing, so none of their changes are lost.
7. **Knowledge lives in a name, a type or a test.** Every new behaviour starts with a test seen red for the right reason. Never turn green by changing an expectation, removing an assertion or lowering a threshold. No comments and no disables (`eslint-disable`, `@ts-expect-error`, `Stryker disable`): the defect gets fixed. If that is impossible, it goes through `AskUserQuestion`, and the approved disable carries `-- reason`.
8. **Targeted while working, complete before the commit.** While working, run what you touch. Before each commit, the repository's full suite is green.
9. **A commit is free, never required; the push waits for {human}.** A turn closes on the audit of the code produced, not on a commit. On a shared tree a commit costs a full suite and disturbs neighbours: commit only when it is useful. Then commit the full path of your files, naming in the message any neighbour's pieces it carries. Push, PR and merge go out only when {human}'s last message approves them (the guard checks it). Otherwise the report gives the local state: the SHA and the lead over upstream if there was a commit.
10. **A hook refusal names the form that passes.** Take it, never bypass it with an equivalent command. Edit with Read, Edit and Write, because a `sed` that matches nothing succeeds silently. A report fits on one page: what was done and measured, with its evidence. What remains has been done or has become a question.

The shell forms the guards refuse most often, and the one that passes:
- verdict: `<command> > "$LOG" 2>&1; echo "EXIT=$?"`, then `grep` on the log, never a verdict read behind a pipe.
- heredoc or `sed -i` that writes a file: Write or Edit; a script for an interpreter is written with Write, then run.
- `git add -A`, `git add .`, `git commit -a`: name the files, `git add <new files>` then `git commit -F <msg> -- <paths>`.
- full suite: only before a commit, chained to it; while working, the targeted tests.
- `run_in_background`: only beyond 600 s (push, commit and its suite, browser e2e stack).
- redirection: into the scratchpad, never into the repository nor /dev/null for a git write.
