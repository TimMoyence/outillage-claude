---
name: ranger
description: Move files of a TypeScript or Angular repository while rewriting every path that designates them. Use when a folder exceeds the entry cap the repository judges, when splitting a folder by topic, or for any "move", "tidy up", "split this folder". Never a git mv or a mv by hand.
---

# ranger

A folder is split by topic, never by file type: `domain/session/`, not `domain/ports/`. A file and its `.spec` stay side by side.

## The plan

A JSON outside the repository (the scratchpad):

```json
{
  "deplacements": { "src/a/cible.ts": "src/a/sujet/cible.ts" },
  "dossiers": { "src/a/vieux": "src/a/neuf" },
  "reecritures": { "eslint.config.js": { "src/a/vieux/**": "src/a/neuf/**" } },
  "globs_acceptes": ["eslint.config.mjs → src/**/__tests__/**"]
}
```

- `deplacements` lists each file, with its `.spec`, its `.html` and its `.scss`.
- `dossiers` declares a folder that disappears and that paths written from the root still designate.
- `reecritures` replaces a text the script cannot read (path built in pieces, glob); a replacement that finds nothing is refused.
- `globs_acceptes` accepts that a glob changes scope, by its key `file → glob` after rewriting.

## The move

1. `node ${CLAUDE_PLUGIN_ROOT}/skills/ranger/scripts/deplacer.mjs <plan.json> --a-blanc` from the repository: each move and each rewritten file, nothing is written.
2. A refusal names its cause (`file:line`) and the form that passes: fix the plan, never the repository by hand.
3. Without `--a-blanc`: rewriting, then `git mv` (history follows).
4. The repository's full suite judges what the script cannot see statically: a path built from segments or from a template.
