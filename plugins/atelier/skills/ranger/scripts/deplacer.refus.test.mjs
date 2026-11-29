import assert from "node:assert/strict";
import { rmSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

import { depot, ranger, statutGit } from "./depot.support.mjs";

const FICHIERS = {
  "src/a.ts": "export const a = 1;\n",
  "src/b.ts": "export const b = 1;\n",
  "src/vieux/v.ts": "export const v = 1;\n",
  "src/core/c.ts": "export const c = 1;\n",
  "src/donnees/source.ts": "export const m = __dirname + '/../migrations';\nexport const ok = join(__dirname, '..');\n",
  "scripts/t.mjs": "const D = 'src/vieux';\n",
  "eslint.config.js": "export default [{ files: ['src/core/**/*.ts'] }];\n",
};

const REFUS = [
  ["une source absente", { deplacements: { "src/absent.ts": "src/y.ts" } }, "missing source: src/absent.ts"],
  ["une destination occupée", { deplacements: { "src/a.ts": "src/b.ts" } }, "occupied destination: src/b.ts"],
  ["deux sources vers une destination", { deplacements: { "src/a.ts": "src/z.ts", "src/b.ts": "src/z.ts" } }, "two sources towards src/z.ts: src/a.ts, src/b.ts"],
  ["un dossier qui disparaît sans être déclaré", { deplacements: { "src/vieux/v.ts": "src/neuf/v.ts" } }, "scripts/t.mjs:1 designates src/vieux, which disappears: declare it in plan.dossiers"],
  [
    "__dirname hors forme reconnue dans un fichier déplacé",
    { deplacements: { "src/donnees/source.ts": "src/donnees/brut/source.ts" } },
    "src/donnees/source.ts:1 builds a path from __dirname outside a recognised form: write join(__dirname, '<chemin>') or declare the text in plan.reecritures",
  ],
  [
    "un glob dont l'ensemble change",
    { deplacements: { "src/core/c.ts": "src/autre/c.ts" } },
    'eslint.config.js:1 the glob src/core/**/*.ts changes (outgoing: src/core/c.ts; incoming: none): rewrite it through plan.reecritures or accept it through plan.globs_acceptes "eslint.config.js → src/core/**/*.ts"',
  ],
  ["un remplacement déclaré qui ne trouve rien", { deplacements: {}, reecritures: { "eslint.config.js": { "src/absent/**": "src/x/**" } } }, 'eslint.config.js: the replacement "src/absent/**" finds nothing'],
];

for (const [cas, plan, cause] of REFUS) {
  test(`RNG-03 · ${cas} est refusé avec sa cause, et rien ne bouge`, () => {
    const racine = depot(FICHIERS);
    const sortie = ranger(racine, plan);
    assert.deepEqual({ code: sortie.code, cause: sortie.texte.includes(cause), statut: statutGit(racine) }, { code: 1, cause: true, statut: "" }, sortie.texte);
  });
}

test("RNG-03 · sans node_modules à côté d'un package.json qui déclare des dépendances, rien ne bouge", () => {
  const racine = depot({ ...FICHIERS, "package.json": '{ "devDependencies": { "typescript": "5" } }\n' });
  rmSync(join(racine, "node_modules"), { recursive: true });
  const sortie = ranger(racine, { deplacements: { "src/a.ts": "src/z.ts" } });
  assert.deepEqual(
    { code: sortie.code, cause: sortie.texte.includes("node_modules missing: install the dependencies before moving"), statut: statutGit(racine) },
    { code: 1, cause: true, statut: "" },
  );
});

test("RNG-03 · une racine en workspaces attend aussi node_modules", () => {
  for (const fichiers of [{ "package.json": '{ "workspaces": ["packages/*"] }\n' }, { "pnpm-workspace.yaml": "packages:\n  - packages/*\n" }]) {
    const racine = depot({ ...FICHIERS, ...fichiers });
    rmSync(join(racine, "node_modules"), { recursive: true });
    const sortie = ranger(racine, { deplacements: { "src/a.ts": "src/z.ts" } });
    assert.deepEqual({ code: sortie.code, cause: sortie.texte.includes("node_modules missing"), statut: statutGit(racine) }, { code: 1, cause: true, statut: "" }, sortie.texte);
  }
});

test("RNG-03 · un package.json sans dépendance n'attend pas de node_modules", () => {
  const racine = depot({ ...FICHIERS, "package.json": '{ "scripts": { "test": "node --test" } }\n' });
  rmSync(join(racine, "node_modules"), { recursive: true });
  const sortie = ranger(racine, { deplacements: { "src/a.ts": "src/z.ts" } });
  assert.deepEqual({ code: sortie.code, statut: statutGit(racine) }, { code: 0, statut: "R  src/a.ts -> src/z.ts\n" }, sortie.texte);
});

test("RNG-03 · un glob réécrit qui rétablit l'ensemble, ou accepté par sa clé fichier → glob d'après la réécriture, passe", () => {
  const reecrit = depot(FICHIERS);
  const parReecriture = ranger(reecrit, {
    deplacements: { "src/core/c.ts": "src/autre/c.ts" },
    reecritures: { "eslint.config.js": { "src/core/**/*.ts": "src/autre/**/*.ts" } },
  });
  const accepte = depot(FICHIERS);
  const parAcceptation = ranger(accepte, {
    deplacements: { "src/core/c.ts": "src/autre/c.ts" },
    reecritures: { "eslint.config.js": { "src/core/**/*.ts": "src/coeur/**/*.ts" } },
    globs_acceptes: ["eslint.config.js → src/coeur/**/*.ts"],
  });
  assert.deepEqual([parReecriture.code, parAcceptation.code], [0, 0], `${parReecriture.texte}${parAcceptation.texte}`);
});
