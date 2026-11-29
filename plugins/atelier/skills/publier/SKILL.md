---
name: publier
description: Ship to production what has been delivered, forgetting nothing. Use for "commit, push, PR", "make it public", "publish", "prepare the release", "write the release email", or an inventory of what goes out. Revalidates the whole diff, commits by batch, pushes and opens the PR when the human's last message asks for it, draws up the 100 % inventory from origin/main to HEAD, then writes the visual release email, jargon-free, readable in Outlook. Writes no product code: a gap found goes to livrer.
argument-hint: "[branch or PR] [email recipients]"
---

# publier

You publish what livrer delivered. The atelier rules of the session context and the repository's `CLAUDE.md` apply; **read the repository's `.claude/publier.md`**: the reader of the email and their trade (`## Lecteur`), the email's style guide (colours, building blocks, examples), recipients, release branches. It overrides this skill. Without it, ask the reader and their trade through `AskUserQuestion`, then write them into `.claude/publier.md` before the email.

## State at launch

!`git fetch -q 2>/dev/null; git status -sb 2>/dev/null | head -20; git log --oneline origin/main..HEAD 2>/dev/null | head -40; true`

## 1. Revalidate the whole diff

The graph first: fresh index (the graph line of the session context; when behind, its command), then `detect_changes` from the gitnexus MCP with `scope: "compare"`, `base_ref: "origin/main"`, `repo` at the repository root. It names each symbol touched and each process it goes through; each process is read, and each caller `impact` names outside the diff is justified. Without GitNexus, `git diff --name-only origin/main...HEAD` and a `git grep -w` on each symbol touched do this work. Then read `git diff origin/main...HEAD` in full, untracked files included: finished features, simplicity, clear responsibilities, a single business logic between front end and back end, exchanges through routes typed by a generated contract (`shape_check` and `api_impact` for each route touched). `semgrep scan --config p/default --metrics=off --json --output <scratchpad>/semgrep.json` on the diff's files when semgrep is installed: each finding is read in its code, and one that holds is a gap. Look for semantic duplications beyond the text: `query` by meaning for each function or computation the diff creates, then the repository's duplicate command, otherwise `formes.mjs` of livrer. Each gap is an `atelier:livrer` batch, which engraves and fixes it before publier resumes; publier fixes nothing itself. Fully delivered task lists no longer exist; a task list still open blocks the publication of the batch it carries.

## 2. Commit, push, open the PR

- The repository's full suite runs inside the commit command, in front of it. One commit per global batch, naming its paths and the neighbour's pieces it carries.
- Push and PR go out with `PUSH_DEMANDE=1`, only if the human's last message asks for them; otherwise the report gives the SHA and the lead over upstream.
- The PR description takes up the inventory of point 3, with its evidence.

## 3. 100 % inventory

- List each novelty visible to a user between what readers see (`origin/main`) and what goes out (`HEAD`): screens, moves, labels, messages, removals. Each one carries its evidence: `file:line` at `HEAD`, or on `origin/main` for a removal.
- The 100 % is measured on the graph: each process that point 1's `detect_changes` reports as touched has its novelty, or a line saying why the user sees nothing of it.
- Rank each one: **STORY** (it changes how the reader works or decides) or **CHORE** (simplification, finish).
- The table novelty → evidence → rank → place (email or full page) is shown at the end of the report: no empty row.

## 4. The release email

The email announces, it does not inventory. Point 3's inventory feeds the PR and the full page of novelties; the email shows only the best of it, so that a hurried reader who has never seen the software reads it all and acts. A long email or a 25-page PDF is not read.

**The choice**

- Three novelties at most, taken among the STORY ones, ranked by what they change for the reader `.claude/publier.md` names. A release with no visible novelty has no email.
- Everything else fits in one line with the exact number: "And N other improvements", with the link to the full page `.claude/publier.md` names. As long as that page is not online, it goes out as an attached PDF in the same form: a cover with the three novelties and clickable questions, then one page per reader question with its drawn diagram, one sentence per change and a link back to the contents. Never a list of changes in the email, never a NEW, IMPROVED or FIXED label.
- No "Coming soon" section unless the human asks: then one line, with no date.

**The form**

- Two minutes of reading at most: 300 words, captions included, counted on the visible text and given in the report.
- The email tells a scene, not a catalogue: the reader's client (or the reader) as the hero, the question that worries them, the software that reveals, an ending that makes them want more. Each novelty is a timestamped moment of the scene, with its screen redrawn, the striking number in large type and the lines in bubbles. It is signed by the team, in the brand's name.
- Subject: the question the reader's client asks, or benefit no. 1, 60 characters at most. Preheader: the promise, in one line. No thanks, no timeline of the journey.
- Sentences have "you" or "your client" as their subject, twenty words at most. Each line stays true for the reader's trade as `.claude/publier.md` names it: a number shown means exactly what the software computes, in the trade's words.
- The visual redraws in cells the real object that changes, with the geometry, labels and colours read in the component: it stays readable when Outlook blocks images. A real screenshot only enters as a hosted image with alt text. Before / after is kept for a screen redesign; a removal is shown struck through where it used to live.
- One single example thread from start to finish: one client, their figures announced as "Example", which cross-check and follow the application's real computation. Everything else is a proven fact.
- The email ends on a single move: a two-to-five-word button leading to novelty no. 1, then a reachable signature.

**Reading, for someone who does not know the software**

- Zero jargon: no code, staging, migration, PR, verdict, no internal abbreviation. "last year", "your goal for the day", "better than planned". A screen is only named by what it lets you do.

**Colour code**: the one in `.claude/publier.md`, one colour for one meaning only across the whole email (now, better, worse, before or removed, still to do). A colour of the real screen is translated into this code. A legend in dots precedes any image that mixes several colours.

**Outlook** (pasted into Outlook web, read in Outlook for Windows)

- Colour, border and radius go on a `<td>`: `bgcolor` and `background-color`, `border`, `border-radius`. No `<span>`, no `<div>`, no `inline-block`.
- A bar: fixed-width cells in a fixed-width table; a vertical bar: `height`, `line-height`, `font-size:1px`, in that order. A mark (dot, cross, icon) lives in its own fixed-width table.
- Meaning does not depend on sizes or radii. Root table at `width="100%"` capped by `max-width:640px`, columns in percentages, inner padding included in the width, inline styles, accents as entities, file 100 % ASCII.
- The building blocks and example emails `.claude/publier.md` names inspire the form; they are not copied.

**Tests before delivery** (a failure rewrites the email)

- Count: 300 words at most, three novelties at most, no attachment other than the full page's PDF, a single button.
- Titles only: the subject, the moments of the scene and the call's title are enough to know what to try.
- Newcomer: a fresh agent, with only the visible text and playing the reader `.claude/publier.md` names, retells the story, the novelties and the expected move, and finds no false sentence; fix and rerun a fresh agent until zero false.
- Images blocked: with no image at all, the email stays complete.
- Each "before" read on `origin/main` (`git show origin/main:<file>`), each "after" at `HEAD`, the same day.
- `grep -c '<span\|<div'` returns 0; `LC_ALL=C grep -c '[^ -~]'` returns 0.
- The email opens in a browser served locally (not `file://`), and is looked at from top to bottom in frames of 360, 480, 600, 800 and 1,280 px: at each width, no horizontal scroll and no element outside the frame. The attached PDF is looked at page by page, with no orphan title at the bottom of a page.

## Report

```text
Published : <branch> · <sha> · <lead over upstream> | PR <url> | local state only
Suite     : <command> → EXIT=0, n passed
Inventory : <n> novelties · <h> stories · <m> chores · table below
Email     : <file path> · <words> words · <k> novelties · span/div 0 · non-ASCII 0 · seen in a browser
Page      : <link to the full page of novelties> · <N> lines
```
