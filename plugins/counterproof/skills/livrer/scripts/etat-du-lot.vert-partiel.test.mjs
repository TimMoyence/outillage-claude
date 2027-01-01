import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const SCRIPT = fileURLToPath(new URL("./etat-du-lot.mjs", import.meta.url));
const { NODE_TEST_CONTEXT: _contexteDuLanceur, ...HORS_DU_LANCEUR } = process.env;
const IDS = ["PAU-1", "PAU-2"];

const chantier = () => {
  const racine = realpathSync(mkdtempSync(join(tmpdir(), "vert-partiel-")));
  const tasklist = join(dirname(racine), `${basename(racine)}-pause.tasklist.json`);
  const poser = (nom, contenu) => writeFileSync(join(racine, nom), contenu);
  const coder = (...valeurs) => poser("heures.mjs", `export const heures = [${valeurs}];\n`);
  coder(10, 10);
  IDS.forEach((id, rang) =>
    poser(
      `${id}.test.mjs`,
      `import { test } from 'node:test';\nimport assert from 'node:assert/strict';\nimport { heures } from './heures.mjs';\ntest('${id}', () => assert.equal(heures[${rang}], 8));\n`,
    ),
  );
  writeFileSync(
    tasklist,
    JSON.stringify({
      objectif: "Les heures vendues sont justes.",
      fini_quand: "Tout rend 8.",
      cadrage: { valide: "Tim, 2026-12-15 : « ok »", critique: { status: "CLEAR" } },
      cmd: "node --test {test}",
      lots: [
        {
          lot: "pause",
          mode: "bug",
          objectif: "La pause se retire.",
          fichiers: ["heures.mjs"],
          cas: IDS.map((id) => ({ id, regle: "Rend 8.", exemples: ["rien → 8"], contre_exemples: ["rien → jamais 10"], test: `${id}.test.mjs :: ${id}`, etat: "todo" })),
          audit: { shortstat: "1", duplications: "FORMES=0", jumelles: "aucune", familles: "0", orphelins: "0" },
        },
      ],
    }),
  );
  const juge = (...options) => {
    const { status, stdout } = spawnSync(process.execPath, [SCRIPT, tasklist, ...options], { cwd: racine, encoding: "utf8", env: HORS_DU_LANCEUR });
    return { status, stdout };
  };
  assert.equal(juge("--gel").status, 0);
  return { juge, coder };
};

test("ARC-4 · un cas rejoué seul ne reverdit pas les autres", () => {
  const { juge, coder } = chantier();
  coder(8, 8);
  juge("--vert");
  coder(8, 10);
  juge("--vert", "PAU-1");
  assert.match(juge().stdout, /the batch moved since the judge saw every case green: --vert/);
  assert.equal(juge("--breaker", "CLEAR").status, 1);
  juge("--vert", "PAU-9");
  assert.match(juge().stdout, /the batch moved since the judge saw every case green: --vert/);
});

test("ARC-4 · des cas rejoués un par un sur le même état verdissent le lot", () => {
  const { juge, coder } = chantier();
  coder(8, 8);
  juge("--vert", "PAU-1");
  juge("--vert", "PAU-2");
  assert.equal(juge("--breaker", "CLEAR").status, 0);
  assert.match(juge().stdout, /^pause · ready/);
});
