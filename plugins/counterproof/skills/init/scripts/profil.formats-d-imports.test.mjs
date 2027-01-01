import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { profilDetecte } from "./profil.mjs";

const SCRIPT = fileURLToPath(new URL("./profil.mjs", import.meta.url));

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
const avecScripts = (scripts) => profilDetecte(pnpm({ scripts }, { "src/a.ts": "" })).architecture;
const verifier = (architecture, fichiers = {}) => {
  const outil = { devDependencies: { "dependency-cruiser": "18" } };
  const racine = pnpm({}, { "apps/web/package.json": { name: "web", ...outil }, ".claude/counterproof.json": { profil: { architecture } }, ...fichiers });
  const { status, stdout } = spawnSync(process.execPath, [SCRIPT, racine, "--verifier"], { encoding: "utf8" });
  return { status, lignes: stdout.trim().split("\n") };
};

test("ARC-3 · seul un format qui rend les violations en code de sortie juge les imports", () => {
  for (const option of ["", " -T err", " --output-type err", " --output-type=err-long", " -T null", " -T teamcity", " --output-type azure-devops", ' -T "err"', " --output-type='teamcity'"])
    assert.equal(avecScripts({ imports: `depcruise src --config x.cjs${option}` }), "pnpm run imports", option);
  for (const option of ["-T err-html -f r.html", "--output-type err-html > r.html", "--output-type=dot", "-T json", "-T text", "--init", '-T "err-html" -f r.html', '--output-type "dot"', "--output-type='json'", "&& depcruise web -T err-html", "-T $FORMAT"])
    assert.equal(avecScripts({ imports: `depcruise src ${option}` }), undefined, option);
  assert.equal(avecScripts({ rapport: "depcruise src -T err-html -f r.html", imports: "depcruise src" }), "pnpm run imports");
});

test("ARC-3 · une configuration portée par un paquet du monorepo n'est pas une dérive", () => {
  const presente = { "apps/web/.dependency-cruiser.cjs": "" };
  for (const commande of [
    "pnpm --filter web exec depcruise --config .dependency-cruiser.cjs src",
    "cd apps/web && pnpm exec depcruise --config .dependency-cruiser.cjs src",
    'pnpm --filter web exec depcruise --config ".dependency-cruiser.cjs" src',
    "pnpm --filter web exec dependency-cruise --config='.dependency-cruiser.cjs' src",
  ]) {
    assert.deepEqual(verifier(commande, presente), { status: 0, lignes: ["DERIVE=0"] }, commande);
    assert.deepEqual(verifier(commande), { status: 1, lignes: ["DERIVE=1", "- architecture: the config .dependency-cruiser.cjs does not exist"] }, commande);
  }
});
