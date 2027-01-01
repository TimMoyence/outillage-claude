import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { profilDetecte } from "./profil.mjs";

const SCRIPT = fileURLToPath(new URL("./profil.mjs", import.meta.url));
const CONFIG = ".dependency-cruiser.cjs";
const COMPOSEE = "pnpm exec depcruise --config .dependency-cruiser.cjs src";

const depot = (fichiers) => {
  const racine = realpathSync(mkdtempSync(join(tmpdir(), "architecture-")));
  for (const [chemin, contenu] of Object.entries(fichiers)) {
    mkdirSync(dirname(join(racine, chemin)), { recursive: true });
    writeFileSync(join(racine, chemin), typeof contenu === "string" ? contenu : JSON.stringify(contenu));
  }
  spawnSync("git", ["init", "-q", racine]);
  spawnSync("git", ["-C", racine, "add", "."]);
  return racine;
};
const pnpm = (paquet, fichiers = {}) => depot({ "pnpm-lock.yaml": "", "package.json": paquet, ...fichiers });
const OUTILLE = { devDependencies: { "dependency-cruiser": "18", typescript: "5" } };
const avecProfil = (architecture) => ({ ".claude/counterproof.json": { profil: architecture === undefined ? {} : { architecture } } });
const architecture = (racine) => profilDetecte(racine).architecture;
const verifier = (racine) => {
  const { status, stdout } = spawnSync(process.execPath, [SCRIPT, racine, "--verifier"], { encoding: "utf8" });
  return { status, lignes: stdout.trim().split("\n") };
};

test("ARC-1 · init propose la commande qui juge les imports", () => {
  const juge = { scripts: { graphe: "depcruise src --output-type dot > graphe.dot", architecture: "depcruise src --config .dependency-cruiser.cjs --ignore-known" } };
  assert.equal(architecture(pnpm({ ...OUTILLE, ...juge }, { [CONFIG]: "", "src/a.ts": "" })), "pnpm run architecture");
  assert.equal(architecture(pnpm(OUTILLE, { [CONFIG]: "", "src/a.ts": "" })), COMPOSEE);
  assert.equal(architecture(pnpm(OUTILLE, { [CONFIG]: "", "src/a.ts": "", ".dependency-cruiser-known-violations.json": "[]" })), "pnpm exec depcruise --config .dependency-cruiser.cjs --ignore-known src");
  assert.equal(architecture(pnpm(OUTILLE, { [CONFIG]: "", "apps/web/a.tsx": "", "packages/b/b.mjs": "", "lib/lisez.md": "" })), "pnpm exec depcruise --config .dependency-cruiser.cjs apps packages");
});

test("ARC-1 · rien ne s'invente sans outil, sans configuration ou sans source", () => {
  assert.equal(architecture(pnpm(OUTILLE, { "src/a.ts": "" })), undefined);
  assert.equal(architecture(pnpm(OUTILLE, { [CONFIG]: "", "autre/a.ts": "" })), undefined);
  assert.equal(architecture(pnpm({}, { [CONFIG]: "", "src/a.ts": "" })), undefined);
  assert.equal(architecture(pnpm({ scripts: { graphe: "depcruise src --output-type dot > graphe.dot" } }, { "src/a.ts": "" })), undefined);
  assert.equal(architecture(pnpm({ scripts: { base: "depcruise-baseline src" } }, { "src/a.ts": "" })), undefined);
});

test("ARC-1 · la vérification dit ce qui manque sans le compter comme une dérive", () => {
  const typescript = { devDependencies: { typescript: "5" } };
  assert.deepEqual(verifier(pnpm(typescript, { "src/a.ts": "", ...avecProfil() })), { status: 0, lignes: ["DERIVE=0", "architecture: no import rule, init proposes them"] });
  assert.deepEqual(verifier(pnpm(OUTILLE, { [CONFIG]: "", "src/a.ts": "", ...avecProfil() })), { status: 0, lignes: ["DERIVE=0", `architecture: the profile lacks ${COMPOSEE}`] });
  assert.deepEqual(verifier(pnpm(OUTILLE, { [CONFIG]: "", "src/a.ts": "", ...avecProfil(COMPOSEE) })), { status: 0, lignes: ["DERIVE=0"] });
  assert.deepEqual(verifier(pnpm(typescript, { "src/a.ts": "", ...avecProfil("make imports") })), { status: 0, lignes: ["DERIVE=0"] });
  assert.deepEqual(verifier(depot({ "pyproject.toml": "", ...avecProfil() })), { status: 0, lignes: ["DERIVE=0"] });
  assert.deepEqual(verifier(depot({ "composer.json": "{}", ...avecProfil() })), { status: 0, lignes: ["DERIVE=0"] });
});

test("ARC-1 · une commande que le dépôt ne porte plus est une dérive", () => {
  assert.deepEqual(verifier(pnpm(OUTILLE, { "src/a.ts": "", ...avecProfil(COMPOSEE) })), { status: 1, lignes: ["DERIVE=1", "- architecture: the config .dependency-cruiser.cjs does not exist"] });
  assert.deepEqual(verifier(pnpm({}, { "src/a.ts": "", ...avecProfil("pnpm run architecture") })), { status: 1, lignes: ["DERIVE=1", "- architecture: the script architecture does not exist"] });
});
