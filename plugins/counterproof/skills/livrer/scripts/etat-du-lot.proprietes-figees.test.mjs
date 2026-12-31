import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const SCRIPT = fileURLToPath(new URL("./etat-du-lot.mjs", import.meta.url));
const { NODE_TEST_CONTEXT: _contexteDuLanceur, ...HORS_DU_LANCEUR } = process.env;
const testDe = (titre, assertion) => `import { test } from 'node:test';\nimport assert from 'node:assert/strict';\nimport { heures } from './heures.mjs';\ntest('PAU-1 · ${titre}', () => ${assertion});\n`;

const casGele = (casEnPlus) => {
  const racine = realpathSync(mkdtempSync(join(tmpdir(), "proprietes-")));
  const tasklist = join(dirname(racine), `${basename(racine)}-pause.tasklist.json`);
  const ecrire = (fichier, contenu) => writeFileSync(join(racine, fichier), contenu);
  ecrire("heures.mjs", "export const heures = () => 10;\n");
  ecrire("heures.test.mjs", testDe("pause", "assert.equal(heures(), 8)"));
  ecrire("heures.proprietes.test.mjs", testDe("jamais plus de 8 h", "assert.ok(heures() <= 8)"));
  const cas = {
    id: "PAU-1",
    regle: "La pause de midi ne compte pas dans les heures vendues.",
    exemples: ["9 h–12 h puis 14 h–19 h → 8 h"],
    contre_exemples: ["9 h–12 h puis 14 h–19 h → jamais 10 h"],
    test: "heures.test.mjs :: PAU-1 · pause",
    etat: "todo",
    ...casEnPlus,
  };
  const lot = { lot: "pause", mode: "bug", objectif: "La pause de midi se retire.", fichiers: ["heures.mjs"], cas: [cas], audit: null };
  const cadrage = { valide: "Tim, 2026-12-15 : « ok »", critique: { status: "CLEAR" } };
  writeFileSync(tasklist, JSON.stringify({ objectif: "Les heures vendues sont justes.", fini_quand: "8 h vendues.", cadrage, cmd: "node --test {test}", lots: [lot] }));
  const juge = (...options) => spawnSync(process.execPath, [SCRIPT, tasklist, ...options], { cwd: racine, encoding: "utf8", env: HORS_DU_LANCEUR });
  const gel = juge("--gel");
  assert.equal(gel.status, 0, gel.stdout + gel.stderr);
  const empreinte = JSON.parse(readFileSync(`${tasklist}.juge/etat.json`, "utf8")).lots.pause.cas["PAU-1"].sha_test;
  ecrire("heures.mjs", "export const heures = () => 8;\n");
  return { juge, racine, ecrire, empreinte };
};
const AVEC_PROPRIETES = { proprietes: "heures.proprietes.test.mjs :: PAU-1 · jamais plus de 8 h", cmd: "node --test heures.test.mjs" };
const refuse = (passage) => {
  assert.equal(passage.status, 1, passage.stdout + passage.stderr);
  assert.match(passage.stdout, /PAU-1: the test moved since its freeze: --regel PAU-1/);
  assert.doesNotMatch(passage.stdout, /PAU-1 green/);
};

test("JUG-2 · les propriétés se figent avec le test : retouchées ou supprimées après le gel, --vert renvoie à --regel", () => {
  const assoupli = casGele(AVEC_PROPRIETES);
  assoupli.ecrire("heures.proprietes.test.mjs", testDe("jamais plus de 8 h", "assert.ok(true)"));
  refuse(assoupli.juge("--vert"));

  const supprime = casGele(AVEC_PROPRIETES);
  rmSync(join(supprime.racine, "heures.proprietes.test.mjs"));
  refuse(supprime.juge("--vert"));
});

test("JUG-2 · des propriétés inchangées verdissent, et un cas sans propriétés garde l'empreinte de git hash-object", () => {
  const inchange = casGele(AVEC_PROPRIETES).juge("--vert");
  assert.equal(inchange.status, 0, inchange.stdout + inchange.stderr);
  assert.match(inchange.stdout, /PAU-1 green/);

  const { racine, empreinte } = casGele({});
  assert.equal(empreinte, spawnSync("git", ["hash-object", join(racine, "heures.test.mjs")], { encoding: "utf8" }).stdout.trim());
});
