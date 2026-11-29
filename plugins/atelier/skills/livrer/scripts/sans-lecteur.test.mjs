import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const SCRIPT = fileURLToPath(new URL("./sans-lecteur.mjs", import.meta.url));

const depot = (base, lot = {}, supprimes = []) => {
  const racine = realpathSync(mkdtempSync(join(tmpdir(), "sans-lecteur-")));
  const ecrire = (fichiers) =>
    Object.entries(fichiers).forEach(([chemin, contenu]) => {
      mkdirSync(dirname(join(racine, chemin)), { recursive: true });
      writeFileSync(join(racine, chemin), contenu);
    });
  spawnSync("git", ["init", "-q", racine]);
  ecrire(base);
  spawnSync("git", ["-C", racine, "add", "-A"]);
  spawnSync("git", ["-C", racine, "-c", "user.name=t", "-c", "user.email=t@exemple.invalid", "commit", "-q", "-m", "base"]);
  ecrire(lot);
  supprimes.forEach((chemin) => rmSync(join(racine, chemin)));
  return racine;
};

const juger = (racine) => spawnSync(process.execPath, [SCRIPT, "HEAD"], { cwd: racine, encoding: "utf8" });

test("un export ajouté par le lot que rien ne lit se signale, et passe dès qu'un autre fichier le lit", () => {
  const ajout = { "src/taux.ts": "export const tauxDeMarge = (marge: number, ca: number) => marge / ca;\n" };
  const seul = juger(depot({ "src/index.ts": "export const rien = 1;\n" }, ajout));
  assert.equal(seul.status, 1, seul.stdout + seul.stderr);
  assert.match(seul.stdout, /^ {2}tauxDeMarge {2}src\/taux\.ts:1 {2}aucun lecteur$/m);
  assert.match(seul.stdout, /^SANS_LECTEUR=1 /m);
  const lu = juger(depot({ "src/index.ts": "export const rien = 1;\n" }, { ...ajout, "src/fiche.ts": 'import { tauxDeMarge } from "./taux";\nexport const fiche = () => tauxDeMarge(1, 2);\n', "src/main.ts": 'import { fiche } from "./fiche";\nfiche();\n' }));
  assert.equal(lu.status, 0, lu.stdout);
  assert.match(lu.stdout, /^SANS_LECTEUR=0 /m);
});

test("un export dont le lot retire le dernier lecteur se signale, même dans un fichier que le lot ne touche pas", () => {
  const racine = depot(
    { "src/ancien.ts": "export function ancienCalcul(a: number) {\n  return a * 2;\n}\n", "src/ecran.ts": 'import { ancienCalcul } from "./ancien";\nexport const ecran = () => ancienCalcul(3);\n', "src/main.ts": 'import { ecran } from "./ecran";\necran();\n' },
    { "src/ecran.ts": "export const ecran = () => 6;\n" },
  );
  const sortie = juger(racine);
  assert.equal(sortie.status, 1, sortie.stdout);
  assert.match(sortie.stdout, /^ {2}ancienCalcul {2}src\/ancien\.ts:1 {2}aucun lecteur$/m);
});

test("un export que seuls des tests lisent se signale comme tel", () => {
  const racine = depot({ "src/main.ts": "console.log(1);\n" }, { "src/taux.ts": "export enum Niveau { Bas, Haut }\n", "src/taux.test.ts": 'import { Niveau } from "./taux";\nNiveau.Bas;\n' });
  const sortie = juger(racine);
  assert.equal(sortie.status, 1, sortie.stdout);
  assert.match(sortie.stdout, /^ {2}Niveau {2}src\/taux\.ts:1 {2}lu seulement par des tests$/m);
});

test("un outil de test, qui importe un framework de test, n'a pas à être lu par la production", () => {
  const racine = depot(
    { "src/main.ts": "console.log(1);\n" },
    {
      "hooks/essais-de-la-garde.mjs": 'import assert from "node:assert/strict";\nexport const juge = (c) => assert.ok(c);\n',
      "hooks/garde.test.mjs": 'import { juge } from "./essais-de-la-garde.mjs";\njuge(1);\n',
    },
  );
  const sortie = juger(racine);
  assert.equal(sortie.status, 0, sortie.stdout);
});

test("en Python et en PHP, un nom lu dans son propre fichier ou par une chaîne de rappel a un lecteur", () => {
  const racine = depot(
    { "outils/main.py": "print(1)\n", "theme/functions.php": "<?php\n" },
    {
      "outils/calcul.py": "def aide(x):\n    return x + 1\n\n\ndef principal():\n    return aide(2)\n\n\nif __name__ == '__main__':\n    principal()\n\n\ndef oublie(y):\n    return y\n",
      "theme/functions.php": "<?php\nfunction smc_init() { return 1; }\nadd_action('init', 'smc_init');\nfunction civicrm_api3_job_smc_ranger(): array { return []; }\n",
    },
  );
  const sortie = juger(racine);
  assert.equal(sortie.status, 1, sortie.stdout);
  assert.match(sortie.stdout, /^ {2}oublie {2}outils\/calcul\.py:13 {2}aucun lecteur$/m);
  assert.doesNotMatch(sortie.stdout, /aide|principal|smc_init|civicrm_api3/);
});

test("un export par défaut, une convention de framework et un export ancien hors des lignes changées ne se signalent pas", () => {
  const racine = depot(
    { "src/vieux.ts": "export const mort = 1;\n\nexport const vivant = 2;\n", "src/main.ts": 'import { vivant } from "./vieux";\nvivant;\n' },
    {
      "src/vieux.ts": "export const mort = 1;\n\nexport const vivant = 3;\n",
      "app/page.tsx": "export const metadata = { title: 't' };\nexport default function Page() {\n  return null;\n}\n",
      "app/api/route.ts": "export async function GET() {\n  return new Response('ok');\n}\n",
    },
  );
  const sortie = juger(racine);
  assert.equal(sortie.status, 0, sortie.stdout);
  assert.match(sortie.stdout, /^SANS_LECTEUR=0 /m);
});
