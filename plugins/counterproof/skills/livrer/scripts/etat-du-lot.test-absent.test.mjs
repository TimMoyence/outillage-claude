import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const SCRIPT = fileURLToPath(new URL("./etat-du-lot.mjs", import.meta.url));
const { NODE_TEST_CONTEXT: _contexteDuLanceur, ...HORS_DU_LANCEUR } = process.env;
const TEST_DE_LA_REGLE = "import { test } from 'node:test';\nimport assert from 'node:assert/strict';\nimport { heures } from './heures.mjs';\ntest('PAU-1 · pause', () => assert.equal(heures(), 8));\n";

const chantierSansTest = (mode, casEnPlus = {}) => {
  const racine = realpathSync(mkdtempSync(join(tmpdir(), "test-absent-")));
  const tasklist = join(dirname(racine), `${basename(racine)}-pause.tasklist.json`);
  const fichierDeTest = join(racine, "heures.test.mjs");
  writeFileSync(join(racine, "heures.mjs"), "export const heures = () => 10;\n");
  writeFileSync(
    tasklist,
    JSON.stringify({
      objectif: "Les heures vendues sont justes.",
      fini_quand: "9 h–12 h puis 14 h–19 h vend 8 h.",
      cadrage: { valide: "Tim, 2026-12-15 : « ok »", critique: { status: "CLEAR" } },
      cmd: "node --test {test}",
      lots: [
        {
          lot: "pause",
          mode,
          objectif: "La pause de midi se retire des heures vendues.",
          fichiers: ["heures.mjs"],
          cas: [
            {
              id: "PAU-1",
              regle: "La pause de midi ne compte pas dans les heures vendues.",
              exemples: ["9 h–12 h puis 14 h–19 h → 8 h"],
              contre_exemples: ["9 h–12 h puis 14 h–19 h → jamais 10 h"],
              test: "heures.test.mjs :: PAU-1 · pause",
              etat: "todo",
              ...casEnPlus,
            },
          ],
          audit: null,
        },
      ],
    }),
  );
  const juge = (...options) => spawnSync(process.execPath, [SCRIPT, tasklist, ...options], { cwd: racine, encoding: "utf8", env: HORS_DU_LANCEUR });
  const casLu = () => JSON.parse(readFileSync(tasklist, "utf8")).lots[0].cas[0];
  const vuDuCas = () => (existsSync(`${tasklist}.juge/etat.json`) ? JSON.parse(readFileSync(`${tasklist}.juge/etat.json`, "utf8")).lots.pause.cas["PAU-1"] : undefined);
  return { juge, casLu, vuDuCas, fichierDeTest };
};

test("JUG-1 · un test absent ne se gèle pas, le refus nomme le fichier à écrire, puis le test écrit se gèle", () => {
  for (const mode of ["bug", "refactor"]) {
    const { juge, casLu, vuDuCas } = chantierSansTest(mode);
    const refus = juge("--gel");
    assert.equal(refus.status, 2, refus.stdout + refus.stderr);
    assert.match(refus.stdout, /PAU-1 not frozen: its test file heures\.test\.mjs does not exist, write it first/);
    assert.doesNotMatch(refus.stdout, /PAU-1 frozen/);
    assert.equal(casLu().etat, "todo");
    assert.equal(vuDuCas(), undefined);
  }
  const { juge, casLu, fichierDeTest } = chantierSansTest("bug");
  writeFileSync(fichierDeTest, TEST_DE_LA_REGLE);
  const gel = juge("--gel");
  assert.equal(gel.status, 0, gel.stdout + gel.stderr);
  assert.match(gel.stdout, /PAU-1 frozen: .*assertion red/);
  assert.equal(casLu().etat, "rouge");
});

test("JUG-1 · un test de propriétés absent ne se gèle pas non plus", () => {
  const { juge, vuDuCas, fichierDeTest } = chantierSansTest("bug", { proprietes: "heures.proprietes.test.mjs" });
  writeFileSync(fichierDeTest, TEST_DE_LA_REGLE);
  const refus = juge("--gel");
  assert.equal(refus.status, 2, refus.stdout + refus.stderr);
  assert.match(refus.stdout, /PAU-1 not frozen: its test file heures\.proprietes\.test\.mjs does not exist, write it first/);
  assert.equal(vuDuCas(), undefined);
});

test("JUG-1 · un test supprimé après son gel ne se regèle pas, et son gel reste", () => {
  const { juge, vuDuCas, fichierDeTest } = chantierSansTest("bug");
  writeFileSync(fichierDeTest, TEST_DE_LA_REGLE);
  assert.equal(juge("--gel").status, 0);
  const gele = vuDuCas();
  rmSync(fichierDeTest);
  const refus = juge("--regel", "PAU-1");
  assert.equal(refus.status, 2, refus.stdout + refus.stderr);
  assert.match(refus.stdout, /PAU-1 not refrozen: its test file heures\.test\.mjs does not exist, write it first/);
  assert.deepEqual(vuDuCas(), gele);
});
