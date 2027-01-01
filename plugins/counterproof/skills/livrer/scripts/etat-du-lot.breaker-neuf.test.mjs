import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const SCRIPT = fileURLToPath(new URL("./etat-du-lot.mjs", import.meta.url));
const { NODE_TEST_CONTEXT: _contexteDuLanceur, ...HORS_DU_LANCEUR } = process.env;

const unLot = (lot, id) => ({
  lot,
  mode: "bug",
  objectif: `Le lot ${lot} rend 8.`,
  fichiers: [`${lot}.mjs`],
  cas: [{ id, regle: `${lot} rend 8.`, exemples: ["rien → 8"], contre_exemples: ["rien → jamais 10"], test: `${lot}.test.mjs :: ${id} · ${lot}`, etat: "todo" }],
  audit: { shortstat: "1 file changed", duplications: "FORMES=0", jumelles: "aucune", familles: "git grep → 0 autre", orphelins: "SANS_LECTEUR=0" },
});

const chantier = () => {
  const racine = realpathSync(mkdtempSync(join(tmpdir(), "breaker-neuf-")));
  const tasklist = join(dirname(racine), `${basename(racine)}-heures.tasklist.json`);
  const lots = [unLot("pause", "PAU-1"), unLot("samedi", "SAM-1")];
  for (const { lot, cas } of lots) {
    writeFileSync(join(racine, `${lot}.mjs`), "export const rendu = () => 10;\n");
    writeFileSync(
      join(racine, `${lot}.test.mjs`),
      `import { test } from 'node:test';\nimport assert from 'node:assert/strict';\nimport { rendu } from './${lot}.mjs';\ntest('${cas[0].id} · ${lot}', () => assert.equal(rendu(), 8));\n`,
    );
  }
  writeFileSync(
    tasklist,
    JSON.stringify({
      objectif: "Les heures vendues sont justes.",
      fini_quand: "Les deux lots rendent 8.",
      cadrage: { valide: "Tim, 2026-12-15 : « ok »", critique: { status: "CLEAR" } },
      cmd: "node --test {test}",
      lots,
    }),
  );
  const juge = (...options) => spawnSync(process.execPath, [SCRIPT, tasklist, ...options], { cwd: racine, encoding: "utf8", env: HORS_DU_LANCEUR });
  const reussi = (...options) => {
    const passage = juge(...options);
    assert.equal(passage.status, 0, passage.stdout + passage.stderr);
    return passage.stdout;
  };
  const verdir = (lot) => {
    reussi("--gel");
    writeFileSync(join(racine, `${lot}.mjs`), "export const rendu = () => 8;\n");
    reussi("--vert");
  };
  return { juge, reussi, verdir };
};

test("SOB-3 · un breaker neuf par lot", () => {
  const { juge, reussi, verdir } = chantier();
  verdir("pause");
  assert.doesNotMatch(juge("--commit").stdout, /next lot/);
  reussi("--breaker", "CLEAR");
  assert.match(reussi("--commit"), /\nnext lot: samedi, with a new breaker\n$/);
  verdir("samedi");
  reussi("--breaker", "CLEAR");
  assert.doesNotMatch(reussi("--commit"), /next lot/);
  assert.doesNotMatch(reussi("--commit"), /next lot/);
});

test("SOB-3 · les passes d'un même lot gardent le même breaker", () => {
  const { reussi, verdir } = chantier();
  verdir("pause");
  assert.match(reussi("--breaker", "COUNTEREXAMPLE"), /^breaker pass 1 in COUNTEREXAMPLE: each counterexample becomes a case.+then the same breaker on the delta/);
  reussi("--breaker", "COUNTEREXAMPLE");
  assert.match(reussi("--breaker", "COUNTEREXAMPLE"), /then the same breaker on the delta.+--breaker ARBITRAGE/);
});
