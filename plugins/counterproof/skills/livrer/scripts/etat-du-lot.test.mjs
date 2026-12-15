import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { causeDuRouge, griefsDuLivrable, lotDe, supprimerLaTasklist } from "./etat-du-lot.mjs";

const SCRIPT = fileURLToPath(new URL("./etat-du-lot.mjs", import.meta.url));
const { NODE_TEST_CONTEXT: _contexteDuLanceur, ...HORS_DU_LANCEUR } = process.env;
const etat = (racine, ...args) => spawnSync(process.execPath, [SCRIPT, ...args], { cwd: racine, encoding: "utf8", env: HORS_DU_LANCEUR });

const TEST_DE_LA_REGLE = "import { test } from 'node:test';\nimport assert from 'node:assert/strict';\nimport { heures } from './heures.mjs';\ntest('PAU-1 · pause', () => assert.equal(heures(), 8));\n";
const TEST_QUI_PASSE_TOUJOURS = "import { test } from 'node:test';\nimport assert from 'node:assert/strict';\ntest('PAU-1 · pause', () => assert.ok(true));\n";
const RETOUCHE = "import { test } from 'node:test';\nimport assert from 'node:assert/strict';\nimport { heures } from './heures.mjs';\n\ntest('PAU-1 · la pause se déduit', () => {\n  assert.equal(heures(), 8);\n});\n";
const AVANT = "export const heures = () => 10;\n";
const CODE = "export const heures = () => 8;\n";

const unCas = (id = "PAU-1", fichier = "heures.test.mjs") => ({
  id,
  regle: "La pause de midi ne compte pas dans les heures vendues.",
  exemples: ["9 h–12 h puis 14 h–19 h → 8 h"],
  contre_exemples: ["9 h–12 h puis 14 h–19 h → jamais 10 h"],
  test: `${fichier} :: ${id} · pause`,
  etat: "todo",
});

const unLot = (mode, cas) => ({
  lot: "pause",
  mode,
  objectif: "La pause de midi se retire des heures vendues.",
  fini_quand: "9 h–12 h puis 14 h–19 h vend 8 h, une journée sans pause garde ses heures.",
  cadrage: { valide: "Tim, 2026-12-15 : « ok »", critique: { status: "CLEAR" } },
  cmd: "node --test {test}",
  fichiers: ["heures.mjs"],
  cas,
  audit: { shortstat: "1 file changed", duplications: "FORMES=0", jumelles: "aucune", familles: "git grep -n pause → 0 autre", orphelins: "SANS_LECTEUR=0" },
});

const chantier = ({ mode = "bug", production = AVANT, tests = { "heures.test.mjs": TEST_DE_LA_REGLE }, cas = [unCas()] } = {}) => {
  const racine = realpathSync(mkdtempSync(join(tmpdir(), "etat-du-lot-")));
  writeFileSync(join(racine, "heures.mjs"), production);
  for (const [fichier, contenu] of Object.entries(tests)) writeFileSync(join(racine, fichier), contenu);
  const tasklist = join(dirname(racine), `${basename(racine)}-pause.tasklist.json`);
  writeFileSync(tasklist, JSON.stringify(unLot(mode, cas), null, 2));
  return { racine, tasklist };
};

const lu = (tasklist) => JSON.parse(readFileSync(tasklist, "utf8"));
const vuParLeJuge = (tasklist) => JSON.parse(readFileSync(join(`${tasklist}.juge`, "etat.json"), "utf8"));
const avec = (tasklist, changer) => {
  const lot = lu(tasklist);
  changer(lot);
  writeFileSync(tasklist, JSON.stringify(lot, null, 2));
};
const reussi = (passage) => {
  assert.equal(passage.status, 0, passage.stdout + passage.stderr);
  return passage;
};
const vertEtClear = (options, chemins = chantier(options)) => {
  reussi(etat(chemins.racine, chemins.tasklist, "--gel"));
  writeFileSync(join(chemins.racine, "heures.mjs"), CODE);
  reussi(etat(chemins.racine, chemins.tasklist, "--vert"));
  reussi(etat(chemins.racine, chemins.tasklist, "--breaker", "CLEAR"));
  return chemins;
};
const griefs = ({ racine, tasklist }) => griefsDuLivrable(lotDe(tasklist), racine, tasklist);

test("le gel joue le cas avant le code : rouge sur l'assertion, la task list ne prend que l'état, les preuves vivent chez le juge", () => {
  const { racine, tasklist } = chantier();
  const gel = reussi(etat(racine, tasklist, "--gel"));
  assert.match(gel.stdout, /^PAU-1 frozen: node --test heures\.test\.mjs → EXIT=1, assertion red \(log \S+\)$/m);
  assert.equal(readFileSync(join(racine, "heures.mjs"), "utf8"), AVANT);
  const cas = lu(tasklist).cas[0];
  assert.deepEqual(cas, { ...unCas(), etat: "rouge" });
  const vu = vuParLeJuge(tasklist).cas["PAU-1"];
  assert.deepEqual(vu.gel, { exit: 1, cause: "assertion" });
  assert.equal(vu.cmd, "node --test heures.test.mjs");
  assert.equal(vu.sha_test, spawnSync("git", ["hash-object", join(racine, "heures.test.mjs")], { encoding: "utf8" }).stdout.trim());
  const blob = createHash("sha256").update(AVANT).digest("hex");
  assert.deepEqual(vu.avant, { "heures.mjs": blob });
  assert.equal(readFileSync(join(`${tasklist}.juge`, blob), "utf8"), AVANT);
});

test("un seul --gel gèle tous les cas, chacun par la commande du lot appliquée à son test", () => {
  const { racine, tasklist } = chantier({
    tests: { "heures.test.mjs": TEST_DE_LA_REGLE, "samedi.test.mjs": TEST_DE_LA_REGLE.replace("PAU-1", "PAU-2") },
    cas: [unCas(), unCas("PAU-2", "samedi.test.mjs")],
  });
  const gel = reussi(etat(racine, tasklist, "--gel"));
  assert.match(gel.stdout, /^PAU-1 frozen: node --test heures\.test\.mjs → EXIT=1/m);
  assert.match(gel.stdout, /^PAU-2 frozen: node --test samedi\.test\.mjs → EXIT=1/m);
  assert.deepEqual(
    lu(tasklist).cas.map((cas) => cas.etat),
    ["rouge", "rouge"],
  );
});

test("un cas qui passe avant le code ne se gèle pas, les autres se gèlent, et le refus se dit", () => {
  const { racine, tasklist } = chantier({
    tests: { "heures.test.mjs": TEST_QUI_PASSE_TOUJOURS, "samedi.test.mjs": TEST_DE_LA_REGLE },
    cas: [unCas(), unCas("PAU-2", "samedi.test.mjs")],
  });
  const gel = etat(racine, tasklist, "--gel");
  assert.equal(gel.status, 1, gel.stdout);
  assert.match(gel.stdout, /^PAU-1 not frozen: node --test heures\.test\.mjs passes before the code, the test does not prove the rule/m);
  assert.deepEqual(
    lu(tasklist).cas.map((cas) => cas.etat),
    ["todo", "rouge"],
  );
  assert.deepEqual(Object.keys(vuParLeJuge(tasklist).cas), ["PAU-2"]);
});

test("une commande propre au cas remplace celle du lot", () => {
  const { racine, tasklist } = chantier();
  avec(tasklist, (lot) => {
    lot.cas[0].cmd = "node --test ./heures.test.mjs";
  });
  assert.match(reussi(etat(racine, tasklist, "--gel")).stdout, /PAU-1 frozen: node --test \.\/heures\.test\.mjs/);
});

test("un rouge de chargement ne se gèle pas : squelette vide ou sans le symbole importé ; un squelette neutre se gèle sur l'assertion", () => {
  for (const squelette of ["", "export const autre = () => 0;\n"]) {
    const { racine, tasklist } = chantier({ production: squelette });
    const gel = etat(racine, tasklist, "--gel");
    assert.equal(gel.status, 1, `${JSON.stringify(squelette)} : ${gel.stdout}`);
    assert.match(gel.stdout, /PAU-1 not frozen: node --test heures\.test\.mjs fails at loading, not on the rule's assertion/);
    assert.equal(lu(tasklist).cas[0].etat, "todo");
  }
  const { racine, tasklist } = chantier({ production: "export const heures = () => 0;\n" });
  reussi(etat(racine, tasklist, "--gel"));
  assert.equal(vuParLeJuge(tasklist).cas["PAU-1"].gel.cause, "assertion");
});

test("seul un rouge de chargement bloque le gel : une cause inconnue passe, écrite et affichée", () => {
  const { racine, tasklist } = chantier();
  avec(tasklist, (lot) => {
    lot.cmd = "echo 'Error: fixture introuvable'; exit 1";
  });
  const gel = reussi(etat(racine, tasklist, "--gel"));
  assert.match(gel.stdout, /red of unknown cause: check that it comes from the rule's assertion/);
  assert.equal(vuParLeJuge(tasklist).cas["PAU-1"].gel.cause, "inconnue");
});

test("une commande verte avant le code mais bavarde n'est pas prise pour un rouge", () => {
  const { racine, tasklist } = chantier();
  avec(tasklist, (lot) => {
    lot.cmd = "head -c 2000000 /dev/zero; exit 0";
  });
  const gel = etat(racine, tasklist, "--gel");
  assert.equal(gel.status, 1, gel.stdout + gel.stderr);
  assert.match(gel.stdout, /passes before the code, the test does not prove the rule/);
});

test("une commande coupée par un signal ne gèle rien", () => {
  const { racine, tasklist } = chantier();
  avec(tasklist, (lot) => {
    lot.cmd = "kill -TERM $$";
  });
  const gel = etat(racine, tasklist, "--gel");
  assert.equal(gel.status, 2, gel.stdout + gel.stderr);
  assert.match(gel.stdout, /PAU-1 not frozen: kill -TERM \$\$ cut by SIGTERM/);
  assert.equal(lu(tasklist).cas[0].etat, "todo");
});

test("un cas sans commande, ni la sienne ni celle du lot, ne se gèle pas", () => {
  const { racine, tasklist } = chantier();
  avec(tasklist, (lot) => {
    delete lot.cmd;
  });
  const gel = etat(racine, tasklist, "--gel");
  assert.equal(gel.status, 2, gel.stdout);
  assert.match(gel.stdout, /PAU-1: the freeze plays a command: give the batch a cmd with \{test\}, or the case its own cmd/);
});

test("un cas déjà gelé ne se regèle pas par --gel : un test retouché passe par --regel", () => {
  const { racine, tasklist } = chantier();
  reussi(etat(racine, tasklist, "--gel"));
  const sha = vuParLeJuge(tasklist).cas["PAU-1"].sha_test;
  writeFileSync(join(racine, "heures.test.mjs"), RETOUCHE);
  assert.match(reussi(etat(racine, tasklist, "--gel")).stdout, /^PAU-1 already frozen: a test touched since goes through --regel PAU-1$/m);
  assert.equal(vuParLeJuge(tasklist).cas["PAU-1"].sha_test, sha);
});

test("le gel tient sans git : seul bash joue la commande, l'empreinte du test étant celle de git hash-object", () => {
  const { racine, tasklist } = chantier();
  const sansGit = mkdtempSync(join(tmpdir(), "sans-git-"));
  symlinkSync("/bin/bash", join(sansGit, "bash"));
  symlinkSync(process.execPath, join(sansGit, "node"));
  const gel = spawnSync(process.execPath, [SCRIPT, tasklist, "--gel"], { cwd: racine, encoding: "utf8", env: { ...HORS_DU_LANCEUR, PATH: sansGit } });
  assert.equal(gel.status, 0, gel.stdout + gel.stderr);
  assert.equal(vuParLeJuge(tasklist).cas["PAU-1"].sha_test, spawnSync("git", ["hash-object", join(racine, "heures.test.mjs")], { encoding: "utf8" }).stdout.trim());
});

test("en refactor, le gel exige le test vert sur l'existant, et le cas est figé", () => {
  const vert = chantier({ mode: "refactor", production: CODE });
  reussi(etat(vert.racine, vert.tasklist, "--gel"));
  assert.equal(lu(vert.tasklist).cas[0].etat, "fige");
  assert.deepEqual(vuParLeJuge(vert.tasklist).cas["PAU-1"].gel, { exit: 0, cause: null });
  const rouge = chantier({ mode: "refactor" });
  const gel = etat(rouge.racine, rouge.tasklist, "--gel");
  assert.equal(gel.status, 1, gel.stdout);
  assert.match(gel.stdout, /PAU-1 not frozen: node --test heures\.test\.mjs fails on the base, the test does not freeze what exists/);
});

test("--vert joue chaque cas après le code : le juge écrit vert et rappelle le rouge du gel", () => {
  const { racine, tasklist } = chantier();
  reussi(etat(racine, tasklist, "--gel"));
  writeFileSync(join(racine, "heures.mjs"), CODE);
  const vert = reussi(etat(racine, tasklist, "--vert"));
  assert.match(vert.stdout, /^PAU-1 green: node --test heures\.test\.mjs → EXIT=0 \(log \S+\); at the freeze EXIT=1, assertion red$/m);
  assert.equal(lu(tasklist).cas[0].etat, "vert");
});

test("--vert laisse rouge un cas que le code ne fait pas encore passer, et le dit", () => {
  const { racine, tasklist } = chantier();
  reussi(etat(racine, tasklist, "--gel"));
  const vert = etat(racine, tasklist, "--vert");
  assert.equal(vert.status, 1, vert.stdout);
  assert.match(vert.stdout, /^PAU-1 still red: node --test heures\.test\.mjs → EXIT=1 \(log \S+\)$/m);
  assert.equal(lu(tasklist).cas[0].etat, "rouge");
});

test("--vert refuse un cas jamais gelé, un test qui a bougé et une commande qui a changé depuis le gel", () => {
  const jamais = chantier();
  const refus = etat(jamais.racine, jamais.tasklist, "--vert");
  assert.equal(refus.status, 1, refus.stdout);
  assert.match(refus.stdout, /^PAU-1 never frozen: --gel before its code$/m);
  const { racine, tasklist } = chantier();
  reussi(etat(racine, tasklist, "--gel"));
  writeFileSync(join(racine, "heures.mjs"), CODE);
  writeFileSync(join(racine, "heures.test.mjs"), RETOUCHE);
  assert.match(etat(racine, tasklist, "--vert").stdout, /^PAU-1: the test moved since its freeze: --regel PAU-1$/m);
  writeFileSync(join(racine, "heures.test.mjs"), TEST_DE_LA_REGLE);
  avec(tasklist, (lot) => {
    lot.cmd = "node --test --test-reporter=spec {test}";
  });
  assert.match(etat(racine, tasklist, "--vert").stdout, /^PAU-1: the command moved since its freeze \(node --test heures\.test\.mjs\)$/m);
  assert.equal(lu(tasklist).cas[0].etat, "rouge");
});

test("un test retouché après son gel se regèle s'il échoue encore sur la production d'avant, puis la production revient", () => {
  const { racine, tasklist } = chantier();
  reussi(etat(racine, tasklist, "--gel"));
  writeFileSync(join(racine, "heures.mjs"), CODE);
  reussi(etat(racine, tasklist, "--vert"));
  writeFileSync(join(racine, "heures.test.mjs"), RETOUCHE);
  const regel = reussi(etat(racine, tasklist, "--regel", "PAU-1"));
  assert.match(regel.stdout, /^PAU-1 refrozen: node --test heures\.test\.mjs → EXIT=1, assertion red on the production before the code \(log \S+\): --vert once the code is back$/m);
  assert.equal(readFileSync(join(racine, "heures.mjs"), "utf8"), CODE);
  const vu = vuParLeJuge(tasklist).cas["PAU-1"];
  assert.equal(vu.sha_test, spawnSync("git", ["hash-object", join(racine, "heures.test.mjs")], { encoding: "utf8" }).stdout.trim());
  assert.deepEqual([vu.gel, vu.vert], [{ exit: 1, cause: "assertion", regel: true }, undefined]);
  assert.equal(lu(tasklist).cas[0].etat, "rouge");
});

test("un test assoupli après son gel ne se regèle pas : il passe sur la production d'avant", () => {
  const { racine, tasklist } = chantier();
  reussi(etat(racine, tasklist, "--gel"));
  const sha = vuParLeJuge(tasklist).cas["PAU-1"].sha_test;
  writeFileSync(join(racine, "heures.mjs"), CODE);
  writeFileSync(join(racine, "heures.test.mjs"), TEST_QUI_PASSE_TOUJOURS);
  const regel = etat(racine, tasklist, "--regel", "PAU-1");
  assert.equal(regel.status, 1, regel.stdout);
  assert.match(regel.stdout, /PAU-1 not refrozen: node --test heures\.test\.mjs passes before the code, the test does not prove the rule/);
  assert.equal(readFileSync(join(racine, "heures.mjs"), "utf8"), CODE);
  assert.equal(vuParLeJuge(tasklist).cas["PAU-1"].sha_test, sha);
});

test("un fichier qu'une voisine écrit pendant le rejeu reste tel qu'elle l'a laissé, et le code du cas est rangé à part", () => {
  const { racine, tasklist } = chantier();
  reussi(etat(racine, tasklist, "--gel"));
  writeFileSync(join(racine, "heures.mjs"), CODE);
  writeFileSync(join(racine, "heures.test.mjs"), RETOUCHE);
  avec(tasklist, (lot) => {
    lot.cas[0].cmd = "printf '%s\\n' 'export const heures = () => 9;' > heures.mjs; node --test heures.test.mjs";
  });
  const regel = etat(racine, tasklist, "--regel", "PAU-1");
  assert.equal(regel.status, 2, regel.stdout);
  const copie = /heures\.mjs \(the case's code kept in (\S+)\) changed during the replay/.exec(regel.stdout)?.[1];
  assert.ok(copie, regel.stdout);
  assert.equal(readFileSync(copie, "utf8"), CODE);
  assert.equal(readFileSync(join(racine, "heures.mjs"), "utf8"), "export const heures = () => 9;\n");
});

test("en refactor, le regel exige le test vert sur l'existant d'avant, et renvoie le cas à figé", () => {
  const { racine, tasklist } = chantier({ mode: "refactor", production: CODE });
  reussi(etat(racine, tasklist, "--gel"));
  writeFileSync(join(racine, "heures.mjs"), "export const heures = () => 4 + 4;\n");
  writeFileSync(join(racine, "heures.test.mjs"), RETOUCHE);
  const regel = reussi(etat(racine, tasklist, "--regel", "PAU-1"));
  assert.match(regel.stdout, /PAU-1 refrozen: node --test heures\.test\.mjs → EXIT=0 on the production before the code/);
  assert.equal(readFileSync(join(racine, "heures.mjs"), "utf8"), "export const heures = () => 4 + 4;\n");
  assert.equal(lu(tasklist).cas[0].etat, "fige");
});

test("le regel ne vaut que pour un cas gelé, et rejoue tel quel un fichier entré au lot après le gel", () => {
  const jamais = chantier();
  const refus = etat(jamais.racine, jamais.tasklist, "--regel", "PAU-1");
  assert.equal(refus.status, 2);
  assert.match(refus.stdout, /PAU-1 was never frozen: freeze it with --gel/);
  const { racine, tasklist } = chantier();
  reussi(etat(racine, tasklist, "--gel"));
  avec(tasklist, (lot) => {
    lot.fichiers.push("pause.mjs");
  });
  writeFileSync(join(racine, "pause.mjs"), "export const pause = 1;\n");
  writeFileSync(join(racine, "heures.test.mjs"), RETOUCHE);
  assert.match(reussi(etat(racine, tasklist, "--regel", "PAU-1")).stdout, /pause\.mjs joined fichiers after the freeze: replayed as it is now/);
});

test("--breaker CLEAR ne s'écrit que sur l'état que le juge a vu tout vert, et l'empreinte se calcule seule", () => {
  const { racine, tasklist } = chantier();
  reussi(etat(racine, tasklist, "--gel"));
  writeFileSync(join(racine, "heures.mjs"), CODE);
  const tropTot = etat(racine, tasklist, "--breaker", "CLEAR");
  assert.equal(tropTot.status, 1, tropTot.stdout);
  assert.match(tropTot.stdout, /the breaker's verdict holds for a state the judge saw all green: --vert on this state first/);
  reussi(etat(racine, tasklist, "--vert"));
  assert.match(reussi(etat(racine, tasklist, "--breaker", "CLEAR")).stdout, /^breaker CLEAR recorded on the batch as it stands \([0-9a-f]{16}\)$/m);
  assert.deepEqual(griefs({ racine, tasklist }), []);
});

test("un COUNTEREXAMPLE compte ses passes ; l'arbitrage cité de l'humain ne ferme qu'à la troisième", () => {
  const { racine, tasklist } = vertEtClear();
  const arbitrage = "Tim, 2026-12-15 : « la découpe tient »";
  assert.match(reussi(etat(racine, tasklist, "--breaker", "COUNTEREXAMPLE")).stdout, /^breaker pass 1 in COUNTEREXAMPLE: each counterexample becomes a case/m);
  assert.match(griefs({ racine, tasklist }).join("\n"), /breaker without CLEAR/);
  const premiere = etat(racine, tasklist, "--breaker", "ARBITRAGE", arbitrage);
  assert.equal(premiere.status, 1);
  assert.match(premiere.stdout, /an arbitration closes the breaker only after its third COUNTEREXAMPLE pass \(1 so far\)/);
  reussi(etat(racine, tasklist, "--breaker", "COUNTEREXAMPLE"));
  assert.match(reussi(etat(racine, tasklist, "--breaker", "COUNTEREXAMPLE")).stdout, /pass 3 in COUNTEREXAMPLE.+--breaker ARBITRAGE/);
  assert.match(etat(racine, tasklist, "--breaker", "ARBITRAGE", "  ").stdout, /an arbitration quotes the human/);
  reussi(etat(racine, tasklist, "--breaker", "ARBITRAGE", arbitrage));
  assert.deepEqual(griefs({ racine, tasklist }), []);
  assert.equal(etat(racine, tasklist, "--breaker", "BLOCK").status, 2);
});

test("un lot gelé, vert, audité et CLEAR sur son état actuel est livrable", () => {
  const { racine, tasklist } = vertEtClear();
  assert.equal(reussi(etat(racine, tasklist)).stdout, "LIVRABLE\n");
});

test("un chemin de fichiers absent au gel puis devenu dossier se juge comme absent, sans planter", () => {
  const { racine, tasklist } = chantier();
  avec(tasklist, (lot) => {
    lot.fichiers.push("captures");
  });
  reussi(etat(racine, tasklist, "--gel"));
  mkdirSync(join(racine, "captures"));
  writeFileSync(join(racine, "captures", "entonnoir.png"), "png");
  writeFileSync(join(racine, "heures.mjs"), CODE);
  reussi(etat(racine, tasklist, "--vert"));
  reussi(etat(racine, tasklist, "--breaker", "CLEAR"));
  assert.equal(reussi(etat(racine, tasklist)).stdout, "LIVRABLE\n");
});

test("le code qui bouge après le vert ou le CLEAR rend le lot non livrable jusqu'au --vert et au breaker sur le delta", () => {
  const { racine, tasklist } = vertEtClear();
  writeFileSync(join(racine, "heures.mjs"), "export const heures = () => 4 + 4;\n");
  const juge = etat(racine, tasklist);
  assert.equal(juge.status, 1);
  assert.match(juge.stdout, /pause · the batch moved since the judge saw every case green: --vert/);
  assert.match(juge.stdout, /pause · the batch moved since the breaker's judgement: rerun it on the delta/);
});

test("un état écrit à la main dans la task list ne vaut rien : seul le juge voit rouge puis vert", () => {
  const { racine, tasklist } = chantier();
  avec(tasklist, (lot) => {
    lot.cas[0].etat = "vert";
  });
  assert.match(griefs({ racine, tasklist }).join("\n"), /PAU-1 not frozen: --gel/);
  reussi(etat(racine, tasklist, "--gel"));
  avec(tasklist, (lot) => {
    lot.cas[0].etat = "vert";
  });
  assert.match(griefs({ racine, tasklist }).join("\n"), /PAU-1 rouge: the code, then --vert/);
});

test("un test modifié après le vert empêche le LIVRÉ", () => {
  const { racine, tasklist } = vertEtClear();
  writeFileSync(join(racine, "heures.test.mjs"), RETOUCHE);
  assert.match(griefs({ racine, tasklist }).join("\n"), /PAU-1: the test moved since its freeze: --regel PAU-1/);
});

test("chaque cas porte des exemples et des contre-exemples écrits entrée → sortie ; le refactor se passe de contre-exemple", () => {
  const { racine, tasklist } = vertEtClear();
  avec(tasklist, (lot) => {
    lot.cas[0].exemples = [];
    lot.cas[0].contre_exemples = ["la pause compte"];
  });
  const sans = griefs({ racine, tasklist }).join("\n");
  assert.match(sans, /PAU-1 without an example \(input → exact output\)/);
  assert.match(sans, /PAU-1: "la pause compte" is not written input → output/);
  avec(tasklist, (lot) => {
    lot.cas[0].exemples = ["9 h–17 h → 8 h"];
    lot.cas[0].contre_exemples = [];
  });
  assert.match(griefs({ racine, tasklist }).join("\n"), /PAU-1 without a counterexample \(input → what must never come out\)/);
  avec(tasklist, (lot) => {
    lot.mode = "refactor";
  });
  assert.doesNotMatch(griefs({ racine, tasklist }).join("\n"), /counterexample/);
});

test("un lot sans objectif, sans critère de fin ou sans cas n'est pas livrable", () => {
  const { racine, tasklist } = vertEtClear();
  avec(tasklist, (lot) => {
    lot.objectif = " ";
    delete lot.fini_quand;
  });
  const manque = griefs({ racine, tasklist }).join("\n");
  assert.match(manque, /no objectif: the goal in one sentence/);
  assert.match(manque, /no fini_quand: the end criterion/);
  avec(tasklist, (lot) => {
    lot.cas = [];
  });
  assert.match(griefs({ racine, tasklist }).join("\n"), /no case/);
});

test("une task list d'avant les cas se refuse en nommant la réécriture", () => {
  const { racine, tasklist } = chantier();
  writeFileSync(tasklist, JSON.stringify({ lot: "pause", mode: "bug", steps: [{ id: "S1" }] }));
  assert.deepEqual(griefs({ racine, tasklist }), ["a task list from before counterproof 4.7 (steps): rewrite it as cases, as boucle.md shows"]);
});

for (const mode of ["feature", "bug"]) {
  test(`un lot ${mode} exige un cadrage validé par l'humain et critiqué CLEAR avant tout`, () => {
    const { racine, tasklist } = vertEtClear({ mode });
    avec(tasklist, (lot) => {
      lot.cadrage = { valide: null, critique: null };
    });
    const manque = griefs({ racine, tasklist }).join("\n");
    assert.match(manque, /contract not validated by the human/);
    assert.match(manque, /contract not criticised/);
    avec(tasklist, (lot) => {
      lot.cadrage = null;
    });
    assert.match(griefs({ racine, tasklist }).join("\n"), /contract not validated by the human/);
  });
}

test("un COUNTEREXAMPLE du cadrage au plafond se ferme par l'arbitrage cité de l'humain, jamais avant ni sans citation", () => {
  const { racine, tasklist } = vertEtClear();
  const arbitrage = "Tim, 2026-12-15 : « on garde 09h refusé »";
  for (const critique of [{ arbitrage }, { status: "BLOCK", passes: 2, arbitrage }, { status: "COUNTEREXAMPLE", passes: 1, arbitrage }, { status: "COUNTEREXAMPLE", passes: 2, arbitrage: "  " }]) {
    avec(tasklist, (lot) => {
      lot.cadrage.critique = critique;
    });
    assert.match(griefs({ racine, tasklist }).join("\n"), /contract not criticised/, JSON.stringify(critique));
  }
  avec(tasklist, (lot) => {
    lot.cadrage.critique = { status: "COUNTEREXAMPLE", passes: 2, arbitrage };
  });
  assert.deepEqual(griefs({ racine, tasklist }), []);
});

test("un refactor fige l'existant sans barrière de cadrage", () => {
  const { racine, tasklist } = chantier({ mode: "refactor", production: CODE });
  reussi(etat(racine, tasklist, "--gel"));
  writeFileSync(join(racine, "heures.mjs"), "export const heures = () => 4 + 4;\n");
  reussi(etat(racine, tasklist, "--vert"));
  reussi(etat(racine, tasklist, "--breaker", "CLEAR"));
  avec(tasklist, (lot) => {
    lot.cadrage = null;
  });
  assert.deepEqual(griefs({ racine, tasklist }), []);
});

test("sans audit mesuré, pas de LIVRÉ, et un audit nul se juge sans planter", () => {
  const { racine, tasklist } = vertEtClear();
  avec(tasklist, (lot) => {
    delete lot.audit.familles;
    delete lot.audit.orphelins;
  });
  assert.match(griefs({ racine, tasklist }).join("\n"), /incomplete audit: familles, orphelins$/m);
  avec(tasklist, (lot) => {
    lot.audit = null;
  });
  assert.match(griefs({ racine, tasklist }).join("\n"), /incomplete audit: shortstat, duplications, jumelles, familles, orphelins/);
});

test("un cas MONEY porte un test de propriétés", () => {
  const { racine, tasklist } = vertEtClear();
  avec(tasklist, (lot) => {
    lot.cas[0].risques = ["MONEY"];
  });
  assert.match(griefs({ racine, tasklist }).join("\n"), /PAU-1 MONEY without a property test \(fast-check\): bounds, zero, rounding, sums that cross-check/);
  writeFileSync(join(racine, "heures.prop.test.mjs"), "test('somme', () => {});\n");
  avec(tasklist, (lot) => {
    lot.cas[0].proprietes = "heures.prop.test.mjs :: somme";
  });
  assert.match(griefs({ racine, tasklist }).join("\n"), /heures\.prop\.test\.mjs contains no property/);
});

test("une fonction exportée que le lot fait naître exige une spec qui l'appelle ; celle qui existait au premier gel non", () => {
  const { racine, tasklist } = chantier({ production: `${AVANT}export function ancienne() { return 0; }\n` });
  reussi(etat(racine, tasklist, "--gel"));
  writeFileSync(
    join(racine, "heures.mjs"),
    `${CODE}export function ancienne() { return 0; }\nexport async function pauseDuJour(jour) { return 0; }\nexport class Planning {}\nexport const SEUIL = 4;\n`,
  );
  reussi(etat(racine, tasklist, "--vert"));
  reussi(etat(racine, tasklist, "--breaker", "CLEAR"));
  const manque = griefs({ racine, tasklist }).join("\n");
  assert.match(manque, /new function pauseDuJour \(heures\.mjs\) without a spec that calls it/);
  assert.match(manque, /new function Planning \(heures\.mjs\)/);
  assert.doesNotMatch(manque, /SEUIL|ancienne/);
  writeFileSync(join(racine, "pause.spec.mjs"), "test('pauseDuJour · jour vide', () => { pauseDuJour(); new Planning(); });\n");
  avec(tasklist, (lot) => {
    lot.specs = ["pause.spec.mjs"];
  });
  reussi(etat(racine, tasklist, "--vert"));
  reussi(etat(racine, tasklist, "--breaker", "CLEAR"));
  assert.deepEqual(griefs({ racine, tasklist }), []);
});

test("--prochaine rend la phase et le cas en cours, sans les preuves du juge", () => {
  const { racine, tasklist } = chantier();
  assert.equal(reussi(etat(racine, tasklist, "--prochaine")).stdout.split("\n")[0], "pause · loop · write then freeze PAU-1: La pause de midi ne compte pas dans les heures vendues.");
  reussi(etat(racine, tasklist, "--gel"));
  const rouge = reussi(etat(racine, tasklist, "--prochaine")).stdout;
  assert.match(rouge, /^pause · loop · code until PAU-1 is green: La pause/m);
  assert.match(rouge, /"id": "PAU-1"/);
  assert.doesNotMatch(rouge, /sha_test|avant|gel"/);
  writeFileSync(join(racine, "heures.mjs"), CODE);
  reussi(etat(racine, tasklist, "--vert"));
  assert.equal(reussi(etat(racine, tasklist, "--prochaine")).stdout, "pause · final pass: audit, breaker, then the commit\n");
  avec(tasklist, (lot) => {
    lot.cadrage.valide = null;
  });
  assert.match(reussi(etat(racine, tasklist, "--prochaine")).stdout, /^pause · scoping: contract not validated by the human/);
});

const depotGit = () => {
  const { racine, tasklist } = chantier();
  for (const args of [["init", "-q"], ["add", "heures.mjs"], ["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "-m", "base"]]) spawnSync("git", ["-C", racine, ...args]);
  return { racine, tasklist };
};

test("--commit refuse un lot non livrable, en nommant ce qui manque", () => {
  const { racine, tasklist } = depotGit();
  const refus = etat(racine, tasklist, "--commit");
  assert.equal(refus.status, 1, refus.stdout);
  assert.match(refus.stdout, /pause · PAU-1 not frozen: --gel/);
});

test("--commit écrit le message du lot et rend les chemins, les fichiers neufs, et ce qui reste hors du lot", () => {
  const { racine, tasklist } = depotGit();
  writeFileSync(join(racine, "heures.mjs"), "export const heures = () => 10;\nexport const voisine = 1;\n");
  reussi(etat(racine, tasklist, "--gel"));
  writeFileSync(join(racine, "heures.mjs"), "export const heures = () => 8;\nexport const voisine = 1;\n");
  writeFileSync(join(racine, "autre.mjs"), "export const autre = 1;\n");
  reussi(etat(racine, tasklist, "--vert"));
  reussi(etat(racine, tasklist, "--breaker", "CLEAR"));
  const commit = reussi(etat(racine, tasklist, "--commit"));
  const message = `${tasklist}.juge/message.txt`;
  assert.equal(
    readFileSync(message, "utf8"),
    "fix(pause): La pause de midi se retire des heures vendues.\n\n- PAU-1 : La pause de midi ne compte pas dans les heures vendues.\n",
  );
  assert.match(commit.stdout, new RegExp(`^message: ${message.replaceAll(".", "\\.")} — complete it in the repository's words, then check it with its commitlint$`, "m"));
  assert.match(commit.stdout, /^new files: git add -- heures\.test\.mjs$/m);
  assert.match(commit.stdout, new RegExp(`^git commit -F ${message.replaceAll(".", "\\.")} -- heures\\.mjs heures\\.test\\.mjs$`, "m"));
  assert.match(commit.stdout, /^left out, changed outside the batch: autre\.mjs$/m);
  assert.match(commit.stdout, /^carried changes made before the first freeze \(a neighbour's\?\), name them in the message: heures\.mjs$/m);
});

test("le message replie chaque règle à cent caractères", () => {
  const { racine, tasklist } = depotGit();
  avec(tasklist, (lot) => {
    lot.cas[0].regle = `${"une règle longue ".repeat(12).trim()}.`;
  });
  reussi(etat(racine, tasklist, "--gel"));
  writeFileSync(join(racine, "heures.mjs"), CODE);
  reussi(etat(racine, tasklist, "--vert"));
  reussi(etat(racine, tasklist, "--breaker", "CLEAR"));
  reussi(etat(racine, tasklist, "--commit"));
  const lignes = readFileSync(`${tasklist}.juge/message.txt`, "utf8").split("\n");
  assert.ok(lignes.every((ligne) => ligne.length <= 100), lignes.join("\n"));
  assert.ok(lignes.filter((ligne) => ligne.startsWith("  une")).length >= 1, lignes.join("\n"));
});

test("le juge se joue dans le dépôt que nomme la task list, même lancé depuis son dossier parent", () => {
  const { racine, tasklist } = vertEtClear({}, depotGit());
  avec(tasklist, (lot) => {
    lot.depot = basename(racine);
  });
  assert.equal(etat(dirname(racine), tasklist).stdout, "LIVRABLE\n");
  writeFileSync(join(racine, "heures.mjs"), "export const heures = () => 9;\n");
  assert.match(etat(dirname(racine), tasklist).stdout, /the batch moved since the breaker's judgement/);
});

test("le juge tient sans git", () => {
  const { racine, tasklist } = vertEtClear();
  const sansGit = spawnSync(process.execPath, [SCRIPT, tasklist], { cwd: racine, encoding: "utf8", env: { PATH: "" } });
  assert.equal(sansGit.stdout, "LIVRABLE\n", sansGit.stderr);
});

test("une task list livrée s'efface avec l'état de son juge", () => {
  const { tasklist } = vertEtClear();
  supprimerLaTasklist(tasklist);
  assert.deepEqual([existsSync(tasklist), existsSync(`${tasklist}.juge`)], [false, false]);
});

test("une option inconnue ou une task list sans le suffixe .tasklist.json est refusée, en nommant la forme qui passe", () => {
  const { racine, tasklist } = chantier();
  const inconnue = etat(racine, tasklist, "--empreinte");
  assert.equal(inconnue.status, 2);
  assert.match(inconnue.stdout, /--empreinte: unknown option; ETAT <task list> \[--gel \[ids\]\|--vert \[ids\]\|--regel id\|--breaker CLEAR\|COUNTEREXAMPLE\|ARBITRAGE "<quote>"\|--commit\|--prochaine\]/);
  const chemin = join(racine, "pause.json");
  writeFileSync(chemin, readFileSync(tasklist));
  for (const option of [[], ["--prochaine"], ["--gel"]]) {
    const refus = etat(racine, chemin, ...option);
    assert.deepEqual(
      { code: refus.status, sortie: refus.stdout },
      { code: 2, sortie: `${chemin}: a task list is named <slug>.tasklist.json, the only name the hooks recognise: rename it to ${join(racine, "pause.tasklist.json")}\n` },
      option.join(" "),
    );
  }
});

test("une ressource que le navigateur ne charge pas est l'effet de la règle, pas un module absent", () => {
  const parcours =
    "  ✘  1 [chromium] › capture.spec.ts:39:7 › chaque capture se charge\n    Error: expect(received).toEqual(expected) // deep equality\n    +     \"chargee\": false,\n    error · Failed to load resource: the server responded with a status of 404 (Not Found) (http://localhost:8090/nouveautes/a.png)\n";
  assert.equal(causeDuRouge(parcours), "assertion");
  assert.equal(causeDuRouge(" FAIL  a.test.ts\nError: Failed to load url ./absent.ts (resolved id: ./absent.ts)\n"), "chargement");
});

test("la cause du rouge se lit sur l'en-tête de l'erreur, jamais dans l'extrait de code", () => {
  const vitestTypeError =
    " FAIL  heures.test.mjs > total\nTypeError: Cannot destructure property 'total' of 'heures(...)' as it is undefined.\n ❯ heures.test.mjs:4:11\n      2| test('total', () => {\n      4|   const { total } = heures([7, 7]);\n      5|   expect(total).toBe(14);\n";
  assert.equal(causeDuRouge(vitestTypeError), "inconnue");
  assert.equal(causeDuRouge(" FAIL  a.test.ts > b\nTypeError: Cannot convert undefined or null to object\n"), "inconnue");
  assert.equal(
    causeDuRouge("  ● calcul › refuse un negatif\n\n    expect(received).toThrow(expected)\n\n    Expected constructor: ErreurMetier\n    Received constructor: TypeError\n\n    Received message: \"(0 , _heures.calcul) is not a function\"\n"),
    "chargement",
  );
  assert.equal(causeDuRouge(" FAIL  heures.test.ts > refus\nAssertionError: expected [Function] to throw error matching /négatif/ but got '__vi_import_0__.calcul is not a function'\n"), "chargement");
  assert.equal(causeDuRouge("    expect(received).toThrow(expected)\n\n    Expected constructor: ErreurMetier\n    Received constructor: RangeError\n    Received message: \"montant négatif\"\n"), "assertion");
  for (const liaison of [
    "TypeError: __vite_ssr_import_0__.Calculateur is not a constructor",
    "AssertionError: expected [Function] to throw error matching /négatif/ but got '__vite_ssr_import_0__.Calculateur is not a constructor'",
    "TypeError: (0 , heures_1.calcul) is not a function",
    "TypeError: (0,__vite_ssr_import_0__.calcul) is not a function",
    "TypeError: (0 , import_heures.calcul) is not a function",
    "TypeError: (0 , heures_1.default) is not a function",
    "TypeError: heures_1.Calculateur is not a constructor",
    "TypeError: import_heures.Calculateur is not a constructor",
    "TypeError: Class extends value undefined is not a constructor or null",
    "RuntimeError: NG0919: Cannot read @Component metadata. This can indicate a runtime circular dependency in your app that needs to be resolved. Find more at https://angular.dev/errors/NG0919",
    "RuntimeError: NG0919: Cannot read @NgModule metadata. This can indicate a runtime circular dependency in your app that needs to be resolved.",
    "Error: Element type is invalid: expected a string (for built-in components) or a class/function (for composite components) but got: undefined. You likely forgot to export your component from the file it's defined in, or you might have mixed up default and named imports.",
  ])
    assert.equal(causeDuRouge(` FAIL  src/heures.test.ts > calcul\n${liaison}\n`), "chargement", liaison);
  for (const execution of ["TypeError: _this.save is not a function", "TypeError: repo.save is not a function", "TypeError: SYNTHESE_2026.map is not a function"])
    assert.equal(causeDuRouge(` FAIL  a.test.ts > b\n${execution}\n ❯ a.test.ts:64:26\n`), "inconnue", execution);
  assert.equal(causeDuRouge(" FAIL  a.test.ts > b\nAssertionError: expected 10 to be 8 // Object.is equality\n ❯ a.test.ts:5:17\n      5|   expect(heures()).toBe(8);\n"), "assertion");
  assert.equal(causeDuRouge("  ● pause › total\n\n    expect(received).toBe(expected) // Object.is equality\n\n    Expected: 8\n    Received: 10\n"), "assertion");
  assert.equal(causeDuRouge("not ok 1 - pause\n  ---\n  error: 'Expected values to be strictly equal'\n  AssertionError [ERR_ASSERTION]: Expected values to be strictly equal:\n"), "assertion");
  assert.equal(causeDuRouge("    Error: expect(locator).toHaveText(expected) failed\n"), "assertion");
  assert.equal(causeDuRouge("AssertionError [ERR_ASSERTION]: Missing expected exception (TypeError).\n"), "assertion");
  assert.equal(causeDuRouge("Error [ERR_MODULE_NOT_FOUND]: Cannot find module '/x/heures.mjs'\n"), "chargement");
  assert.equal(causeDuRouge("src/a.ts(3,1): error TS2304: Cannot find name 'x'.\n"), "chargement");
  assert.equal(causeDuRouge("Error: fixture introuvable\n"), "inconnue");
  assert.equal(
    causeDuRouge("  ● Reservation › enregistre\n\n    expect(jest.fn()).toHaveBeenCalledWith(...expected)\n\n    Number of calls: 0\n    > 13 |     expect(repo.save).toHaveBeenCalledWith({ id: 1 });\n"),
    "assertion",
  );
  assert.equal(causeDuRouge("    expect(spy).not.toHaveBeenCalledTimes(expected)\n"), "assertion");
  assert.equal(causeDuRouge(" FAIL  a.test.ts > b\nError: Snapshot `b 1` mismatched\n\n- Expected\n+ Received\n"), "assertion");
  assert.equal(causeDuRouge("Error: expected number of assertions to be 2, but got 1\n"), "assertion");
  assert.equal(causeDuRouge("AssertionError: expected 'x' to be 'y'\n- TypeError: attendu dans le stderr\n+ rien\n"), "assertion");
});
