---
name: publier
description: "Ship to production what has been delivered, forgetting nothing. Use for \"commit, push, PR\", \"make it public\", \"publish\", \"prepare the release\", \"write the release email\", or an inventory of what goes out. Revalidates the whole diff, commits by batch, pushes the working branch once the full suite passes and opens the PR — a protected branch only on the human's order —, draws up the 100 % inventory from origin/main to HEAD, then writes the visual release email, jargon-free, readable in Outlook. Writes no product code: a gap found goes to livrer."
argument-hint: "[branch or PR] [email recipients]"
---

# publier

You publish what livrer delivered. The counterproof rules of the session context and the repository's `CLAUDE.md` apply; **read the repository's `.claude/publier.md`**: the reader of the email and their trade (`## Lecteur`), the email's style guide (colours, building blocks, examples), recipients, release branches. It overrides this skill. Without it, ask the reader and their trade through `AskUserQuestion`, then write them into `.claude/publier.md` before the email.

## State at launch

Read it first: `git fetch -q`, `git status -sb`, and `git log --oneline origin/main..HEAD`.

## 1. Revalidate the whole diff

The graph first: fresh index (the graph line of the session context; when behind, the refresh it launched has ended, its journal closing on `[counterproof] EXIT=0`), then `detect_changes` from the gitnexus MCP with `scope: "compare"`, `base_ref: "origin/main"`, `repo` at the repository root. It names each symbol touched and each process it goes through; each process is read, and each caller `impact` names outside the diff is justified. Without GitNexus, `git diff --name-only origin/main...HEAD` and a `git grep -w` on each symbol touched do this work. Then read `git diff origin/main...HEAD` in full, untracked files included: finished features, simplicity, clear responsibilities, a single business logic between front end and back end, exchanges through routes typed by a generated contract (`shape_check` and `api_impact` for each route touched). `semgrep scan --config p/default --metrics=off --json --output <scratchpad>/semgrep.json` on the diff's files when semgrep is installed: each finding is read in its code, and one that holds is a gap. Look for semantic duplications beyond the text: `query` by meaning for each function or computation the diff creates, then the repository's duplicate command, otherwise `formes.mjs` of livrer. Each gap is an `counterproof:livrer` batch, which engraves and fixes it before publier resumes; publier fixes nothing itself. Fully delivered task lists no longer exist; a task list still open blocks the publication of the batch it carries.

## 2. Commit, push, open the PR

- livrer has already committed each delivered task list. What remains uncommitted goes out one commit per batch, under the pre-commit hook, naming its paths and the neighbour's pieces it carries.
- The full suite runs once, before the push: the pre-push hook plays it, otherwise it is chained in front of the push. A working branch is pushed once it passes, and its PR opened. A protected branch (`main`, `production`, `pre-production`, `formation`, origin's default branch, the settings' `branchesProtegees`) is pushed with `PUSH_DEMANDE=1`, and a merge goes out, only if the human's last message orders it (a merge also on their answer to a question that names the PR); otherwise the report gives the SHA and the lead over upstream.
- The PR description takes up the inventory of point 3, with its evidence.

## 3. 100 % inventory

- List each novelty visible to a user between what readers see (`origin/main`) and what goes out (`HEAD`): screens, moves, labels, messages, removals. Each one carries its evidence: `file:line` at `HEAD`, or on `origin/main` for a removal.
- The 100 % is measured on the graph: each process that point 1's `detect_changes` reports as touched has its novelty, or a line saying why the user sees nothing of it.
- Rank each one: **VISIBLE** (the reader sees it on a screen: a new capability, a number computed differently, a visible fix, an input refusal lifted, an edge case that now shows otherwise) or **INVISIBLE** (internal check, code renaming, performance, security, CI, tests, dependencies).
- Every VISIBLE item reaches the full page of novelties; an INVISIBLE one lives in the PR only. Several VISIBLE items of one change make one novelty.
- Mark each VISIBLE item that **changes numbers already seen** on existing files (a computation, a conversion, a value taken over automatically): it names the files touched and what the reader must check, or "nothing to do".
- The table novelty → evidence → rank → numbers that move → place (email, full page or PR) is shown at the end of the report: no empty row.

## 4. The release email

The email announces, it does not inventory. Point 3's inventory feeds the PR; its VISIBLE items feed the full page of novelties; the email shows only the first three entries of that page, so that a hurried reader reads it all and acts. A long email or a 25-page PDF is not read.

**The full page of novelties** reads at two levels: the sentence speaks to the user of the software, with the screen's exact words; each word of the software carries an "i" bubble that defines it in one sentence for someone who never opened it, taken from a single glossary shared by every page. One voice ("you"), no developer word, nothing invisible. One entry is, in this order:

- a title that states the change, active voice, about seven words, never a question;
- "Before, …" then "Now, …", one sentence each;
- for an entry that changes numbers already seen: the files touched and what to check, or "nothing to do". These entries open the page;
- a figured example and a headline number, only when they shed light;
- an optional picture: a real screenshot cropped on the zone that changes, taken on a demo file, with its alt text; a drawing only for a computation no screen shows;
- the screens where the change reads, main screen first, each by its real title and a direct link. Buttons, tabs and checkboxes are never named.

When the repository engraves these rules in a test (`.claude/publier.md` names it), a page is rewritten until that test passes; the test is never loosened to let a page through.

**The choice**

- Three novelties at most: the first three entries of the full page, in its order. A release with no visible novelty has no email.
- Everything else fits in one line with the exact number: "And N other novelties", with the link to the full page `.claude/publier.md` names. As long as that page is not online, it goes out as an attached PDF in the same form: a cover with the three novelties and clickable questions, then one page per reader question with its drawn diagram, one sentence per change and a link back to the contents. Never a list of changes in the email, never a NEW, IMPROVED or FIXED label.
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

- Zero jargon: no code, staging, migration, PR, verdict, error code, modal, window, tile, widget, deployment, configuration, no internal abbreviation, and no word of the code vocabulary list the repository keeps. A banned word stays banned in its trade sense too: pick another word. "last year", "your goal for the day", "better than planned".
- Say what the reader can do or read, never where to click: no button, tab, checkbox, card, menu or gauge, and no label between quotation marks. In the email, a screen is named by what it lets you do; on the full page, by its real title with its link.
- One reader, one voice: "you". Never "I", "my", "we", "one", nor the voice of another role (the expert, the manager, the client). A mode is called by the screen's own word, never by another name.

**Colour code**: the one in `.claude/publier.md`, one colour for one meaning only across the whole email (now, better, worse, before or removed, still to do). A colour of the real screen is translated into this code. A legend in dots precedes any image that mixes several colours.

**Outlook** (pasted into Outlook web, read in Outlook for Windows)

- Colour, border and radius go on a `<td>`: `bgcolor` and `background-color`, `border`, `border-radius`. No `<span>`, no `<div>`, no `inline-block`.
- A bar: fixed-width cells in a fixed-width table; a vertical bar: `height`, `line-height`, `font-size:1px`, in that order. A mark (dot, cross, icon) lives in its own fixed-width table.
- Meaning does not depend on sizes or radii. Root table at `width="100%"` capped by `max-width:640px`, columns in percentages, inner padding included in the width, inline styles, accents as entities, file 100 % ASCII.
- The building blocks and example emails `.claude/publier.md` names inspire the form; they are not copied.

**Tests before delivery** (a failure rewrites the email)

- Count: 300 words at most, three novelties at most, no attachment other than the full page's PDF, a single button.
- Titles only: the subject, the moments of the scene and the call's title are enough to know what to try.
- Newcomer, on the email and on the full page alike: two fresh agents read the visible text only. The user reads without the bubbles, the newcomer reads with them. Each retells each novelty and the expected move, flags every sentence it cannot understand, and lists every false sentence against the code at `HEAD`; fix and rerun fresh agents until zero false and zero not understood.
- Consistency: the full page online is compared with the file that goes out (same entries, same numbers), and each entry with itself: its "Now" sentence, its example and its picture never contradict each other.
- The repository's test of the full page (named in `.claude/publier.md`) passes on the page that goes out.
- Images blocked: with no image at all, the email stays complete.
- Each "before" read on `origin/main` (`git show origin/main:<file>`), each "after" at `HEAD`, the same day.
- `grep -c '<span\|<div'` returns 0; `LC_ALL=C grep -c '[^ -~]'` returns 0.
- The email opens in a browser served locally (not `file://`), and is looked at from top to bottom in frames of 360, 480, 600, 800 and 1,280 px: at each width, no horizontal scroll and no element outside the frame. The attached PDF is looked at page by page, with no orphan title at the bottom of a page.

## Report

```text
Published : <branch> · <sha> · <lead over upstream> | PR <url> | local state only
Suite     : <command> → EXIT=0, n passed
Inventory : <n> novelties · <v> visible · <i> invisible · <c> change numbers already seen · table below
Email     : <file path> · <words> words · <k> novelties · span/div 0 · non-ASCII 0 · seen in a browser
Page      : <link to the full page of novelties> · <N> novelties · its repository test EXIT=0
```
