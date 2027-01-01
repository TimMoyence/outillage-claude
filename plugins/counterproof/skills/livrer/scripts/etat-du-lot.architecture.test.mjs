import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const SCRIPT = fileURLToPath(new URL("./etat-du-lot.mjs", import.meta.url));
const { NODE_TEST_CONTEXT: _contexteDuLanceur, ...HORS_DU_LANCEUR } = process.env;
const IDS = ["PAU-1", "PAU-2"];

const chantier = (architecture) => {
  const racine = realpathSync(mkdtempSync(join(tmpdir(), "architecture-")));
  const tasklist = join(dirname(racine), `${basename(racine)}-pause.tasklist.json`);
  const poser = (nom, contenu) => writeFileSync(join(racine, nom), contenu);
  const profiler = (commande) => poser(".claude/counterproof.json", JSON.stringify({ profil: { architecture: commande } }));
  const coder = (...valeurs) => poser("heures.mjs", `export const heures = [${valeurs}];\n`);
  mkdirSync(join(racine, ".claude"));
  if (architecture !== undefined) profiler(architecture);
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
  const cas = () => JSON.parse(readFileSync(tasklist, "utf8")).lots[0].cas.map(({ etat }) => etat);
  const lu = (nom) => (existsSync(join(racine, nom)) ? readFileSync(join(racine, nom), "utf8") : null);
  return { tasklist, juge, cas, lu, poser, profiler, coder };
};

test("ARC-2 · le lot n'est prêt que si la règle d'imports passe", () => {
  const { juge, cas, coder } = chantier("exit 1");
  coder(8, 8);
  const vert = juge("--vert");
  assert.equal(vert.status, 1);
  assert.match(vert.stdout, /^architecture: exit 1 → EXIT=1 \(log .+\)$/m);
  assert.deepEqual(cas(), ["vert", "vert"]);
  assert.match(juge().stdout, /^pause · architecture: exit 1 → EXIT=1 \(log .+\)$/m);
  juge("--breaker", "CLEAR");
  assert.equal(juge("--commit").status, 1);
});

test("ARC-2 · une commande qui passe, absente ou vide ne laisse aucun grief", () => {
  for (const commande of ["true", undefined, "", "  ", "`true`"]) {
    const { juge, coder } = chantier(commande);
    coder(8, 8);
    assert.equal(juge("--vert").status, 0);
    juge("--breaker", "CLEAR");
    assert.equal(juge().stdout, "pause · ready: run --commit, which closes it and prints its commit\n");
    assert.equal(juge("--commit").status, 0);
    assert.doesNotMatch(juge().stdout, /architecture/);
  }
});

test("ARC-2 · un outil absent et une commande coupée se nomment", () => {
  const absent = chantier("outil-absent-du-poste src");
  absent.coder(8, 8);
  assert.match(absent.juge("--vert").stdout, /^architecture: outil-absent-du-poste src → EXIT=127 \(log .+\)$/m);
  const coupee = chantier("kill -KILL $$");
  coupee.coder(8, 8);
  const vert = coupee.juge("--vert");
  assert.notEqual(vert.status, 0);
  assert.match(vert.stdout, /^architecture: kill -KILL \$\$ cut by SIGKILL \(log .+\)$/m);
  assert.match(coupee.juge().stdout, /architecture: kill -KILL \$\$ cut by SIGKILL/);
});

test("ARC-2 · la commande se joue une seule fois, quand tous les cas sont verts et déjà écrits", () => {
  const { tasklist, juge, lu, profiler, coder } = chantier();
  profiler(`echo joue >> joue.log; cp "${tasklist}.juge/etat.json" vu.json`);
  coder(8, 10);
  juge("--vert");
  assert.equal(lu("joue.log"), null);
  coder(8, 8);
  assert.equal(juge("--vert").status, 0);
  assert.equal(lu("joue.log"), "joue\n");
  const pendant = JSON.parse(lu("vu.json")).lots.pause;
  assert.deepEqual(IDS.map((id) => Boolean(pendant.cas[id].vert)), [true, true]);
  assert.equal(pendant.architecture, undefined);
});

test("ARC-2 · un code ou une commande changés redemandent un passage", () => {
  const { juge, profiler, poser } = chantier("true");
  poser("heures.mjs", "export const heures = [8, 8];\n");
  juge("--vert");
  juge("--breaker", "CLEAR");
  profiler("true && true");
  assert.match(juge().stdout, /^pause · architecture: true && true not played on this state: --vert$/m);
  assert.equal(juge("--vert").status, 0);
  assert.doesNotMatch(juge().stdout, /architecture/);
  poser("heures.mjs", "export const heures = [8, 8, 8];\n");
  assert.match(juge().stdout, /architecture: true && true not played on this state: --vert/);
});
