---
name: design
description: Find the visual direction of a screen before its code. Use for a new screen, a redesign, "make it beautiful", "it looks AI-made", "propose designs", "another style", or when livrer scopes a lot whose screen is new or redesigned. Reads the project's design system and the trade's best screens, shows two or three genuinely opposed directions as images, and records the human's choice. Writes no product code: livrer builds the chosen direction.
---

# design

A direction is chosen on images, never on words, and before the first line of code. The judge of `livrer` refuses to freeze a lot marked `"ecran": "nouveau"` or `"refonte"` without what this skill records. A correction (a label, a field, a defect) keeps the style in place and skips this skill.

## 1. Know the ground

- The project's design system: tokens, fonts, components, two neighbouring screens captured as they are. A direction reuses them; what it changes in them is said.
- The content: real data from the fixtures, the longest name, the empty case. Never lorem ipsum: the content decides the structure.
- The one thing the user comes to do, and where: on a phone in a hurry, at a desk all day.
- On the web, three to five recent screens that solve the same task well, in the trade and outside it. Keep what makes each one work, with its address; copy none.

## 2. Oppose the directions

Two or three. Write each one as `nom`, `police` (the families and their role), `structure` (how the screen is organised), `densite` (how much is seen at once). They must differ in structure first: the same layout in two palettes is one direction. One of them takes a risk the trade has not taken yet, and says which.

Avoid what every generated page does: cream with serif and terracotta, black with one acid accent, rows of identical rounded cards, small capitals above every title, decorative arrows and gradients.

## 3. Show them

One HTML page per direction in the scratchpad, with the project's tokens and the real content, captured at 375 and 1,280 px. Look at each capture before showing it: a direction with a cut text is not judged on its merits. Assemble one image per direction and put the images in front of the human through the means the session has to show a file, never by opening an application.

Then one `AskUserQuestion`: one option per direction, the recommendation first, each with what it gains and its defect. A mix asked by the human becomes a new direction, shown before it is chosen.

## 4. Record the choice

In the open lot of the task list, before its first freeze; each image is kept next to the task list and named by its absolute path:

```json
"ecran": "refonte",
"directions": [
  { "nom": "Registre", "image": "/<path>.png", "police": "narrow serif for figures", "structure": "one dense list", "densite": "high" },
  { "nom": "Atelier", "image": "/<path>.png", "police": "wide sans", "structure": "one task at a time", "densite": "low" }
],
"choix": { "direction": "Atelier", "humain": "<human, date: «their answer»>" }
```

The code then holds the chosen direction: its tokens and components go into the project's design system, never next to it. Motion serves a change of state, lasts under 300 ms and respects `prefers-reduced-motion`. `livrer` has the delivered screen graded on `references/grille.json`.
