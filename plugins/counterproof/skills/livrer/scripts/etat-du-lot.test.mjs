import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { causeDuRouge, empreinteDeLaStep, empreinteDuLot, griefsDuLivrable } from "./etat-du-lot.mjs";

const SCRIPT = fileURLToPath(new URL("./etat-du-lot.mjs", import.meta.url));

const depot = () => {
  const racine = realpathSync(mkdtempSync(join(tmpdir(), "etat-du-lot-")));
  spawnSync("git", ["init", "-q", racine]);
  writeFileSync(join(racine, "heures.mjs"), "export const heures = () => 8;\n");
  writeFileSync(join(racine, "heures.test.mjs"), "test('pause', () => heures());\n");
  return racine;
};

const empreinteDe = (racine, chemin) => spawnSync("git", ["-C", racine, "hash-object", chemin], { encoding: "utf8" }).stdout.trim();

const lotVert = (racine, mode = "bug") => {
  const lot = {
    lot: "pause",
    mode,
    contrat: { must: ["la pause se déduit"], must_not: [], risques: [], valide: "Tim, 2026-11-21 : « ok »", critique: { status: "CLEAR" } },
    carte: { prod: ["heures.mjs"], tests: ["heures.test.mjs"] },
    base: { sha: "abc", rouges_connus: [] },
    steps: [
      {
        id: "S1",
        test: "heures.test.mjs :: pause",
        prod: ["heures.mjs"],
        etat: "vert",
        sha_test: empreinteDe(racine, "heures.test.mjs"),
        avant: { "heures.mjs": null },
        preuve: "ROUGE … · VERT node --test → EXIT=0",
      },
    ],
    final: {
      audit: { shortstat: "1 file changed", duplications: "dup:ast 0", jumelles: "aucune", familles: "git grep -n 'pause' → 0 autre occurrence", orphelins: "SANS_LECTEUR=0" },
      breaker: { status: "CLEAR", empreinte: null },
    },
  };
  lot.steps[0].contre_preuve =
    mode === "refactor" ? { exit: 0, cause: null, empreinte: empreinteDeLaStep(lot.steps[0], racine) } : { exit: 1, cause: "assertion", empreinte: empreinteDeLaStep(lot.steps[0], racine) };
  lot.final.breaker.empreinte = empreinteDuLot(lot, racine);
  return lot;
};

const { NODE_TEST_CONTEXT: _contexteDuLanceur, ...HORS_DU_LANCEUR } = process.env;
const etat = (racine, ...args) => spawnSync(process.execPath, [SCRIPT, ...args], { cwd: racine, encoding: "utf8", env: HORS_DU_LANCEUR });
const contrePreuveDe = (racine, tasklist) => etat(racine, tasklist, "--contre-preuve", "S1");

const depotAvecBase = (testDeLaStep) => {
  const racine = realpathSync(mkdtempSync(join(tmpdir(), "contre-preuve-")));
  writeFileSync(join(racine, "heures.mjs"), "export const heures = () => 10;\n");
  writeFileSync(join(racine, "heures.test.mjs"), testDeLaStep);
  const lot = {
    lot: "pause",
    mode: "bug",
    contrat: { must: ["la pause se déduit"] },
    carte: { prod: ["heures.mjs"], tests: ["heures.test.mjs"] },
    steps: [{ id: "S1", test: "heures.test.mjs :: pause", prod: ["heures.mjs"], cmd: "node --test heures.test.mjs", etat: "vert", preuve: "x" }],
  };
  const tasklist = join(racine, "..", `${racine.split("/").pop()}-pause.tasklist.json`);
  writeFileSync(tasklist, JSON.stringify(lot, null, 2));
  const gel = etat(racine, tasklist, "--gel", "S1");
  assert.equal(gel.status, 0, gel.stdout + gel.stderr);
  writeFileSync(join(racine, "heures.mjs"), "export const heures = () => 8;\n");
  return { racine, tasklist };
};

const AVANT = "export const heures = () => 10;\n";
const blobDe = (contenu) => createHash("sha256").update(contenu).digest("hex");

test("le gel fige le test et range la production d'avant hors de la task list, sous son empreinte", () => {
  const { racine, tasklist } = depotAvecBase(TEST_QUI_PASSE_TOUJOURS);
  const step = JSON.parse(readFileSync(tasklist, "utf8")).steps[0];
  assert.equal(step.sha_test, empreinteDe(racine, "heures.test.mjs"));
  assert.deepEqual(step.avant, { "heures.mjs": `blob:${blobDe(AVANT)}` });
  assert.equal(readFileSync(join(`${tasklist}.avant`, blobDe(AVANT)), "utf8"), AVANT);
  assert.doesNotMatch(readFileSync(tasklist, "utf8"), new RegExp(Buffer.from(AVANT).toString("base64")));
});

test("une task list qui porte encore ses états d'avant en base64 s'allège au premier gel, sans en perdre aucun", () => {
  const { racine, tasklist } = depotAvecBase(TEST_QUI_PASSE_TOUJOURS);
  const ancien = "export const heures = () => 7;\n";
  const lot = JSON.parse(readFileSync(tasklist, "utf8"));
  lot.steps.unshift({ id: "S0", test: "heures.test.mjs :: pause", prod: ["heures.mjs"], etat: "vert", avant: { "heures.mjs": Buffer.from(ancien).toString("base64"), "neuf.mjs": null } });
  writeFileSync(tasklist, JSON.stringify(lot, null, 2));
  const gel = etat(racine, tasklist, "--gel", "S1");
  assert.equal(gel.status, 0, gel.stdout + gel.stderr);
  const allege = JSON.parse(readFileSync(tasklist, "utf8")).steps[0];
  assert.deepEqual(allege.avant, { "heures.mjs": `blob:${blobDe(ancien)}`, "neuf.mjs": null });
  assert.equal(readFileSync(join(`${tasklist}.avant`, blobDe(ancien)), "utf8"), ancien);
});

test("une fonction exportée qui existait avant la step, rangée sous son empreinte, n'exige pas de spec neuve", () => {
  const racine = depot();
  const source = "export const heures = () => 8;\nexport function pauseDuJour() { return 0; }\n";
  writeFileSync(join(racine, "heures.mjs"), source);
  const tasklist = join(racine, "pause.tasklist.json");
  mkdirSync(`${tasklist}.avant`);
  writeFileSync(join(`${tasklist}.avant`, blobDe(source)), source);
  const lot = lotVert(racine);
  lot.steps[0].avant = { "heures.mjs": `blob:${blobDe(source)}` };
  assert.deepEqual(griefsDuLivrable(lot, racine, tasklist), []);
});

test("--prochaine rend la step en cours sans son état d'avant, ou la phase quand toutes sont vertes", () => {
  const racine = depot();
  const lot = lotVert(racine);
  lot.steps.push({ id: "S2", must: "la pause du samedi compte", etat: "rouge", avant: { "heures.mjs": `blob:${"1".repeat(64)}` } });
  const tasklist = join(racine, "pause.tasklist.json");
  writeFileSync(tasklist, JSON.stringify(lot));
  const enCours = etat(racine, tasklist, "--prochaine");
  assert.equal(enCours.status, 0, enCours.stderr);
  assert.match(enCours.stdout, /^pause · loop · next step S2 rouge: la pause du samedi compte$/m);
  assert.match(enCours.stdout, /"id": "S2"/);
  assert.doesNotMatch(enCours.stdout, /"id": "S1"|avant|blob:/);
  lot.steps.pop();
  writeFileSync(tasklist, JSON.stringify(lot));
  assert.equal(etat(racine, tasklist, "--prochaine").stdout, "pause · final pass: audit, breaker, then the report\n");
});

const lotSansModule = (mode) => {
  const racine = realpathSync(mkdtempSync(join(tmpdir(), "gel-")));
  writeFileSync(join(racine, "heures.test.mjs"), TEST_QUI_PASSE_TOUJOURS);
  const tasklist = join(racine, "..", `${racine.split("/").pop()}-neuf.tasklist.json`);
  writeFileSync(tasklist, JSON.stringify({ lot: "neuf", mode, steps: [{ id: "S1", test: "heures.test.mjs :: pause", prod: ["heures.mjs"], cmd: "node --test heures.test.mjs" }] }));
  return { racine, tasklist };
};

const contrePreuveSurSquelette = (squelette) => {
  const racine = realpathSync(mkdtempSync(join(tmpdir(), "squelette-")));
  writeFileSync(join(racine, "heures.mjs"), squelette);
  writeFileSync(join(racine, "heures.test.mjs"), TEST_DE_LA_REGLE);
  const tasklist = join(racine, "..", `${racine.split("/").pop()}-neuf.tasklist.json`);
  writeFileSync(tasklist, JSON.stringify({ lot: "neuf", mode: "bug", steps: [{ id: "S1", test: "heures.test.mjs :: pause", prod: ["heures.mjs"], cmd: "node --test heures.test.mjs", etat: "vert", preuve: "x" }] }));
  assert.equal(etat(racine, tasklist, "--gel", "S1").status, 0);
  writeFileSync(join(racine, "heures.mjs"), "export const heures = () => 8;\n");
  return { racine, tasklist, sortie: contrePreuveDe(racine, tasklist) };
};

test("un rouge de chargement n'est pas le rouge de la regle : squelette vide ou sans le symbole importe", () => {
  for (const squelette of ["", "export const autre = () => 0;\n"]) {
    const { racine, tasklist, sortie } = contrePreuveSurSquelette(squelette);
    assert.equal(sortie.status, 1, `${JSON.stringify(squelette)} : ${sortie.stdout}`);
    assert.match(sortie.stdout, /loading red/);
    const lot = JSON.parse(readFileSync(tasklist, "utf8"));
    assert.equal(lot.steps[0].contre_preuve.cause, "chargement");
    assert.match(griefsDuLivrable(lot, racine, tasklist).join("\n"), /S1: the counter-proof fails at loading, not on the rule's assertion/);
  }
  const { tasklist, sortie } = contrePreuveSurSquelette("export const heures = () => 0;\n");
  assert.equal(sortie.status, 0, sortie.stdout);
  assert.equal(JSON.parse(readFileSync(tasklist, "utf8")).steps[0].contre_preuve.cause, "assertion");
});

test("la cause du rouge se lit sur l'en-tete de l'erreur, jamais dans l'extrait de code", () => {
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

test("seul un rouge de chargement bloque : une cause inconnue passe, ecrite et affichee", () => {
  const { racine, tasklist } = depotAvecBase(TEST_DE_LA_REGLE);
  avecCommande(tasklist, "echo 'Error: fixture introuvable'; exit 1");
  const sortie = contrePreuveDe(racine, tasklist);
  assert.equal(sortie.status, 0, sortie.stdout);
  assert.match(sortie.stdout, /red of unknown cause: check that it comes from the rule's assertion/);
  const lot = JSON.parse(readFileSync(tasklist, "utf8"));
  assert.equal(lot.steps[0].contre_preuve.cause, "inconnue");
  assert.doesNotMatch(griefsDuLivrable(lot, racine, tasklist).join("\n"), /contre-preuve/);
});

test("hors refactor, un module neuf se gele par son squelette, jamais absent", () => {
  const { racine, tasklist } = lotSansModule("bug");
  const gel = etat(racine, tasklist, "--gel", "S1");
  assert.equal(gel.status, 2, gel.stdout);
  assert.match(gel.stdout, /heures\.mjs does not exist: a new module is frozen through its exported skeleton/);
  assert.equal(JSON.parse(readFileSync(tasklist, "utf8")).steps[0].avant, undefined);
  const refactor = lotSansModule("refactor");
  assert.equal(etat(refactor.racine, refactor.tasklist, "--gel", "S1").status, 0);
  assert.deepEqual(JSON.parse(readFileSync(refactor.tasklist, "utf8")).steps[0].avant, { "heures.mjs": null });
});

test("sans etat d'avant, ou pour un fichier ajoute apres le gel, la contre-preuve s'arrete sans rien toucher", () => {
  const { racine, tasklist } = depotAvecBase(TEST_DE_LA_REGLE);
  const lot = JSON.parse(readFileSync(tasklist, "utf8"));
  lot.steps[0].prod.push("neuf.mjs");
  writeFileSync(tasklist, JSON.stringify(lot, null, 2));
  const horsDuGel = contrePreuveDe(racine, tasklist);
  assert.equal(horsDuGel.status, 2, horsDuGel.stdout);
  assert.match(horsDuGel.stdout, /neuf\.mjs is not in the before-state of S1/);
  delete lot.steps[0].avant;
  writeFileSync(tasklist, JSON.stringify(lot, null, 2));
  const sansAvant = contrePreuveDe(racine, tasklist);
  assert.equal(sansAvant.status, 2);
  assert.match(sansAvant.stdout, /S1 has no before-state: the step is frozen with --gel S1 before the production/);
  assert.equal(readFileSync(join(racine, "heures.mjs"), "utf8"), "export const heures = () => 8;\n");
});

const TEST_DE_LA_REGLE = "import { test } from 'node:test';\nimport assert from 'node:assert/strict';\nimport { heures } from './heures.mjs';\ntest('pause', () => assert.equal(heures(), 8));\n";
const TEST_QUI_PASSE_TOUJOURS = "import { test } from 'node:test';\nimport assert from 'node:assert/strict';\ntest('pause', () => assert.ok(true));\n";

test("la contre-preuve rejoue le test sur la production de base : il rougit, la production revient intacte", () => {
  const { racine, tasklist } = depotAvecBase(TEST_DE_LA_REGLE);
  const sortie = contrePreuveDe(racine, tasklist);
  assert.equal(sortie.status, 0, sortie.stdout + sortie.stderr);
  assert.match(sortie.stdout, /S1 counter-proof: node --test heures\.test\.mjs → EXIT=1/);
  assert.equal(readFileSync(join(racine, "heures.mjs"), "utf8"), "export const heures = () => 8;\n");
  const step = JSON.parse(readFileSync(tasklist, "utf8")).steps[0];
  assert.equal(step.contre_preuve.exit, 1);
  assert.equal(step.contre_preuve.empreinte, empreinteDeLaStep(step, racine));
});

test("un test qui passe sans le code de la step ne prouve pas la regle", () => {
  const { racine, tasklist } = depotAvecBase(TEST_QUI_PASSE_TOUJOURS);
  const sortie = contrePreuveDe(racine, tasklist);
  assert.equal(sortie.status, 1);
  const lot = JSON.parse(readFileSync(tasklist, "utf8"));
  assert.equal(lot.steps[0].contre_preuve.exit, 0);
  assert.match(griefsDuLivrable(lot, racine, tasklist).join("\n"), /S1: the counter-proof passes without the step's code/);
});

const avecCommande = (tasklist, cmd) => {
  const lot = JSON.parse(readFileSync(tasklist, "utf8"));
  lot.steps[0].cmd = cmd;
  writeFileSync(tasklist, JSON.stringify(lot, null, 2));
};

test("une commande verte sur la base mais bavarde n'est pas prise pour un rouge", () => {
  const { racine, tasklist } = depotAvecBase(TEST_DE_LA_REGLE);
  avecCommande(tasklist, "head -c 2000000 /dev/zero; exit 0");
  const sortie = contrePreuveDe(racine, tasklist);
  assert.equal(sortie.status, 1, sortie.stdout + sortie.stderr);
  const lot = JSON.parse(readFileSync(tasklist, "utf8"));
  assert.equal(lot.steps[0].contre_preuve.exit, 0);
  assert.match(griefsDuLivrable(lot, racine, tasklist).join("\n"), /S1: the counter-proof passes without the step's code/);
});

test("une commande coupee par un signal n'est pas une contre-preuve", () => {
  const { racine, tasklist } = depotAvecBase(TEST_DE_LA_REGLE);
  avecCommande(tasklist, "kill -TERM $$");
  const sortie = contrePreuveDe(racine, tasklist);
  assert.equal(sortie.status, 2, sortie.stdout + sortie.stderr);
  assert.match(sortie.stdout, /cut by SIGTERM/);
  assert.equal(JSON.parse(readFileSync(tasklist, "utf8")).steps[0].contre_preuve, undefined);
  assert.equal(readFileSync(join(racine, "heures.mjs"), "utf8"), "export const heures = () => 8;\n");
});

test("la contre-preuve tient sans git : seul bash joue la commande", () => {
  const { racine, tasklist } = depotAvecBase(TEST_DE_LA_REGLE);
  const sansGit = mkdtempSync(join(tmpdir(), "sans-git-"));
  symlinkSync("/bin/bash", join(sansGit, "bash"));
  symlinkSync(process.execPath, join(sansGit, "node"));
  const sortie = spawnSync(process.execPath, [SCRIPT, tasklist, "--contre-preuve", "S1"], { cwd: racine, encoding: "utf8", env: { ...HORS_DU_LANCEUR, PATH: sansGit } });
  assert.equal(sortie.status, 0, sortie.stdout + sortie.stderr);
  assert.match(sortie.stdout, /EXIT=1/);
});

test("changer la commande d'une step apres sa contre-preuve la rend caduque", () => {
  const racine = depot();
  const lot = lotVert(racine);
  lot.steps[0].cmd = "node --test heures.test.mjs";
  lot.steps[0].contre_preuve.empreinte = empreinteDeLaStep(lot.steps[0], racine);
  lot.steps[0].cmd = "true";
  assert.match(griefsDuLivrable(lot, racine).join("\n"), /S1 moved since its counter-proof/);
});

test("une contre-preuve interrompue sans restauration se restaure au prochain appel du juge", () => {
  const { racine, tasklist } = depotAvecBase(TEST_DE_LA_REGLE);
  const sauvegarde = `${tasklist}.restauration.json`;
  writeFileSync(sauvegarde, JSON.stringify([{ chemin: join(racine, "heures.mjs"), actuel: Buffer.from("export const heures = () => 8;\n").toString("base64") }]));
  writeFileSync(join(racine, "heures.mjs"), "export const heures = () => 10;\n");
  const sortie = spawnSync(process.execPath, [SCRIPT, tasklist], { cwd: racine, encoding: "utf8", env: HORS_DU_LANCEUR });
  assert.match(sortie.stdout, /restored after an interrupted counter-proof: .*heures\.mjs/);
  assert.equal(readFileSync(join(racine, "heures.mjs"), "utf8"), "export const heures = () => 8;\n");
  assert.equal(existsSync(sauvegarde), false);
});

test("une contre-preuve encore en cours dans un autre processus n'est restaurée par aucun appel du juge ; morte, elle l'est", () => {
  const { racine, tasklist } = depotAvecBase(TEST_DE_LA_REGLE);
  const sauvegarde = `${tasklist}.restauration.json`;
  const fichiers = [{ chemin: join(racine, "heures.mjs"), actuel: Buffer.from("export const heures = () => 8;\n").toString("base64") }];
  writeFileSync(join(racine, "heures.mjs"), "export const heures = () => 10;\n");
  writeFileSync(sauvegarde, JSON.stringify({ pid: process.pid, fichiers }));
  const enCours = etat(racine, tasklist, "--prochaine");
  assert.doesNotMatch(enCours.stdout, /restored/);
  assert.equal(readFileSync(join(racine, "heures.mjs"), "utf8"), "export const heures = () => 10;\n");
  assert.equal(existsSync(sauvegarde), true);
  writeFileSync(sauvegarde, JSON.stringify({ pid: spawnSync("true").pid, fichiers }));
  assert.match(etat(racine, tasklist, "--prochaine").stdout, /restored after an interrupted counter-proof: .*heures\.mjs/);
  assert.equal(readFileSync(join(racine, "heures.mjs"), "utf8"), "export const heures = () => 8;\n");
  assert.equal(existsSync(sauvegarde), false);
});

test("une step gelee sous la v2, sans etat d'avant, reste jugee sans contre-preuve ; une step gelee par --gel l'exige", () => {
  const racine = depot();
  const lot = lotVert(racine);
  delete lot.steps[0].contre_preuve;
  delete lot.steps[0].avant;
  assert.deepEqual(griefsDuLivrable(lot, racine), []);
  lot.steps[0].avant = { "heures.mjs": null };
  assert.match(griefsDuLivrable(lot, racine).join("\n"), /S1 without counter-proof/);
});

test("une step verte sans contre-preuve, ou modifiee depuis, empeche le LIVRÉ", () => {
  const racine = depot();
  const lot = lotVert(racine);
  delete lot.steps[0].contre_preuve;
  assert.match(griefsDuLivrable(lot, racine).join("\n"), /S1 without counter-proof/);
  const relance = lotVert(racine);
  writeFileSync(join(racine, "heures.mjs"), "export const heures = () => 9;\n");
  assert.match(griefsDuLivrable(relance, racine).join("\n"), /S1 moved since its counter-proof/);
});

test("en refactor, la contre-preuve passe sur la base : le test fige l'existant", () => {
  const racine = depot();
  const lot = lotVert(racine, "refactor");
  assert.deepEqual(griefsDuLivrable(lot, racine), []);
  lot.steps[0].contre_preuve.exit = 1;
  assert.match(griefsDuLivrable(lot, racine).join("\n"), /S1: the counter-proof fails on the base/);
});

test("une step MONEY porte un test de proprietes et un breaker CLEAR sur la step", () => {
  const racine = depot();
  const lot = lotVert(racine);
  const step = lot.steps[0];
  step.risques = ["MONEY"];
  const griefs = griefsDuLivrable(lot, racine).join("\n");
  assert.match(griefs, /S1 MONEY without a property test/);
  assert.match(griefs, /S1 MONEY without a breaker CLEAR on the step/);
  writeFileSync(join(racine, "heures.prop.test.mjs"), "test('somme', () => {});\n");
  step.proprietes = "heures.prop.test.mjs :: somme";
  assert.match(griefsDuLivrable(lot, racine).join("\n"), /heures\.prop\.test\.mjs contains no property/);
  writeFileSync(join(racine, "heures.prop.test.mjs"), "import fc from 'fast-check';\ntest('somme', () => fc.assert(fc.property(fc.nat(), (n) => n >= 0)));\n");
  step.contre_preuve.empreinte = empreinteDeLaStep(step, racine);
  step.breaker = { status: "CLEAR", empreinte: empreinteDeLaStep(step, racine) };
  lot.final.breaker.empreinte = empreinteDuLot(lot, racine);
  assert.deepEqual(griefsDuLivrable(lot, racine), []);
  writeFileSync(join(racine, "heures.mjs"), "export const heures = () => 7;\n");
  assert.match(griefsDuLivrable(lot, racine).join("\n"), /S1 moved since its breaker's CLEAR/);
});

test("une step SECURITY ou TENANT exige son breaker, pas de test de proprietes", () => {
  const racine = depot();
  const lot = lotVert(racine);
  lot.steps[0].risques = ["TENANT"];
  const griefs = griefsDuLivrable(lot, racine).join("\n");
  assert.match(griefs, /S1 TENANT without a breaker CLEAR on the step/);
  assert.doesNotMatch(griefs, /property/);
});

test("--empreinte suivi d'une step imprime l'empreinte de la step", () => {
  const racine = depot();
  const lot = lotVert(racine);
  const chemin = join(racine, "pause.tasklist.json");
  writeFileSync(chemin, JSON.stringify(lot));
  const sortie = spawnSync(process.execPath, [SCRIPT, chemin, "--empreinte", "S1"], { cwd: racine, encoding: "utf8" });
  assert.equal(sortie.stdout.trim(), empreinteDeLaStep(lot.steps[0], racine));
});

test("le juge se joue dans le dépôt que nomme la task list, même lancé depuis son dossier parent", () => {
  const racine = depot();
  const tasklist = join(dirname(racine), `${basename(racine)}-pause.tasklist.json`);
  writeFileSync(tasklist, JSON.stringify({ ...lotVert(racine), depot: basename(racine) }));
  assert.equal(etat(dirname(racine), tasklist).stdout, "LIVRABLE\n");
  writeFileSync(join(racine, "heures.mjs"), "export const heures = () => 9;\n");
  assert.match(etat(dirname(racine), tasklist).stdout, /S1 moved since its counter-proof/);
});

test("un lot vert, audité, CLEAR sur son empreinte actuelle est livrable", () => {
  const racine = depot();
  assert.deepEqual(griefsDuLivrable(lotVert(racine), racine), []);
});

test("une step sans preuve ou pas verte empêche le LIVRÉ", () => {
  const racine = depot();
  const lot = lotVert(racine);
  lot.steps.push({ id: "S2", test: "heures.test.mjs :: autre", prod: [], etat: "rouge", sha_test: null, preuve: null });
  lot.steps[0].preuve = null;
  const griefs = griefsDuLivrable(lot, racine).join("\n");
  assert.match(griefs, /S1 vert without evidence/);
  assert.match(griefs, /S2 rouge/);
});

test("un test modifié après son gel empêche le LIVRÉ", () => {
  const racine = depot();
  const lot = lotVert(racine);
  writeFileSync(join(racine, "heures.test.mjs"), "test('pause', () => { /* assoupli */ });\n");
  assert.match(griefsDuLivrable(lot, racine).join("\n"), /S1: the test moved since its freeze/);
});

test("le CLEAR du breaker ne vaut que pour l'état du lot qu'il a jugé", () => {
  const racine = depot();
  const lot = lotVert(racine);
  writeFileSync(join(racine, "heures.mjs"), "export const heures = () => 10;\n");
  assert.match(griefsDuLivrable(lot, racine).join("\n"), /the batch moved since the breaker's judgement/);
  lot.final.breaker.status = "COUNTEREXAMPLE";
  assert.match(griefsDuLivrable(lot, racine).join("\n"), /breaker without CLEAR/);
});

test("sans audit mesuré, pas de LIVRÉ", () => {
  const racine = depot();
  const lot = lotVert(racine);
  lot.final.audit = { shortstat: "1 file changed" };
  assert.match(griefsDuLivrable(lot, racine).join("\n"), /incomplete audit: duplications, jumelles, familles/);
});

test("un audit sans la traque des défauts de la même famille dans l'application n'est pas livrable", () => {
  const racine = depot();
  const lot = lotVert(racine);
  delete lot.final.audit.familles;
  assert.match(griefsDuLivrable(lot, racine).join("\n"), /incomplete audit: familles$/m);
});

test("un audit sans le verdict de ce que le lot laisse sans lecteur n'est pas livrable", () => {
  const racine = depot();
  const lot = lotVert(racine);
  delete lot.final.audit.orphelins;
  assert.match(griefsDuLivrable(lot, racine).join("\n"), /incomplete audit: orphelins$/m);
});

test("une fonction exportée que la step fait naître exige une spec qui l'appelle, au-delà du test du lecteur", () => {
  const racine = depot();
  writeFileSync(
    join(racine, "heures.mjs"),
    "export const heures = () => 8;\nexport async function pauseDuJour(jour) { return 0; }\nexport class Planning {}\nexport const ecart = async <T>(a: T): Promise<T> => a;\nexport const SEUIL = 4;\n",
  );
  const lot = lotVert(racine);
  const griefs = griefsDuLivrable(lot, racine).join("\n");
  assert.match(griefs, /S1: new function pauseDuJour \(heures\.mjs\) without a spec that calls it/);
  assert.match(griefs, /S1: new function Planning \(heures\.mjs\)/);
  assert.match(griefs, /S1: new function ecart \(heures\.mjs\)/);
  assert.doesNotMatch(griefs, /SEUIL|function heures /);
  writeFileSync(join(racine, "pause.test.mjs"), "test('pauseDuJour · jour vide', () => { pauseDuJour(); new Planning(); ecart(1); });\n");
  lot.carte.tests.push("pause.test.mjs");
  lot.final.breaker.empreinte = empreinteDuLot(lot, racine);
  assert.deepEqual(griefsDuLivrable(lot, racine), []);
});

test("une fonction exportée qui existait avant la step n'exige pas de spec neuve", () => {
  const racine = depot();
  const source = "export const heures = () => 8;\nexport function pauseDuJour() { return 0; }\n";
  writeFileSync(join(racine, "heures.mjs"), source);
  const lot = lotVert(racine);
  lot.steps[0].avant = { "heures.mjs": Buffer.from(source).toString("base64") };
  assert.deepEqual(griefsDuLivrable(lot, racine), []);
});

test("un audit et un breaker encore nuls se jugent en griefs, sans planter", () => {
  const racine = depot();
  const lot = lotVert(racine);
  lot.final = { audit: null, breaker: null };
  const griefs = griefsDuLivrable(lot, racine).join("\n");
  assert.match(griefs, /incomplete audit: shortstat, duplications, jumelles, familles/);
  assert.match(griefs, /breaker without CLEAR/);
});

for (const mode of ["feature", "bug"]) {
  test(`un lot ${mode} exige un contrat validé par l'humain et critiqué CLEAR avant tout`, () => {
    const racine = depot();
    const lot = lotVert(racine, mode);
    lot.contrat.valide = null;
    lot.contrat.critique = null;
    const griefs = griefsDuLivrable(lot, racine).join("\n");
    assert.match(griefs, /contract not validated by the human/);
    assert.match(griefs, /contract not criticised/);
    lot.contrat.valide = "Tim, 2026-10-27 : « ok »";
    lot.contrat.critique = { status: "CLEAR" };
    assert.deepEqual(griefsDuLivrable(lot, racine), []);
  });
}

test("un COUNTEREXAMPLE au plafond se ferme par l'arbitrage cité de l'humain, jamais par un CLEAR forgé", () => {
  const racine = depot();
  const lot = lotVert(racine, "bug");
  lot.contrat.critique = { status: "COUNTEREXAMPLE", passes: 2 };
  lot.final.breaker.status = "COUNTEREXAMPLE";
  lot.final.passes = 3;
  const griefs = griefsDuLivrable(lot, racine).join("\n");
  assert.match(griefs, /contract not criticised CLEAR/);
  assert.match(griefs, /breaker without CLEAR/);
  lot.contrat.critique.arbitrage = "Tim, 2026-11-21 : « on garde 09h refusé »";
  lot.final.breaker.arbitrage = "Tim, 2026-11-21 : « la découpe tient »";
  assert.deepEqual(griefsDuLivrable(lot, racine), []);
  writeFileSync(join(racine, "heures.mjs"), "export const heures = () => 10;\n");
  assert.match(griefsDuLivrable(lot, racine).join("\n"), /the batch moved since the breaker's judgement/);
});

test("un arbitrage ne ferme la critique qu'au plafond, sur un COUNTEREXAMPLE rendu, jamais sans passe ni dès la première", () => {
  const racine = depot();
  const arbitrage = "Tim, 2026-11-21 : « ok »";
  for (const critique of [{ arbitrage }, { status: "BLOCK", passes: 2, arbitrage }, { status: "COUNTEREXAMPLE", passes: 1, arbitrage }, { status: "COUNTEREXAMPLE", passes: 2, arbitrage: "  " }]) {
    const lot = lotVert(racine, "bug");
    lot.contrat.critique = critique;
    assert.match(griefsDuLivrable(lot, racine).join("\n"), /contract not criticised/, JSON.stringify(critique));
  }
  const lot = lotVert(racine, "bug");
  lot.final.breaker = { ...lot.final.breaker, status: "COUNTEREXAMPLE", arbitrage };
  lot.final.passes = 2;
  assert.match(griefsDuLivrable(lot, racine).join("\n"), /breaker without CLEAR/);
  lot.final.passes = 3;
  assert.deepEqual(griefsDuLivrable(lot, racine), []);
});

test("un contrat encore nul se juge en griefs, sans planter", () => {
  const racine = depot();
  const lot = lotVert(racine, "bug");
  lot.contrat = null;
  assert.match(griefsDuLivrable(lot, racine).join("\n"), /contract not validated by the human/);
});

test("un refactor fige l'existant sans barrière de contrat", () => {
  const racine = depot();
  const lot = lotVert(racine, "refactor");
  lot.contrat.valide = null;
  lot.contrat.critique = null;
  assert.deepEqual(griefsDuLivrable(lot, racine), []);
});

test("le juge tient sans git, l'empreinte d'un fichier étant celle de git hash-object", () => {
  const racine = depot();
  const chemin = join(racine, "pause.tasklist.json");
  writeFileSync(chemin, JSON.stringify(lotVert(racine)));
  const script = fileURLToPath(new URL("./etat-du-lot.mjs", import.meta.url));
  const sansGit = spawnSync(process.execPath, [script, chemin], { cwd: racine, encoding: "utf8", env: { PATH: "" } });
  assert.equal(sansGit.stdout, "LIVRABLE\n", sansGit.stderr);
  const gel = spawnSync(process.execPath, [script, chemin, "--gel", "S1"], { cwd: racine, encoding: "utf8", env: { PATH: "" } });
  assert.match(gel.stdout, /S1 frozen: sha_test [0-9a-f]{40}, before-state of 1 file/, gel.stderr);
  assert.equal(JSON.parse(readFileSync(chemin, "utf8")).steps[0].sha_test, empreinteDe(racine, "heures.test.mjs"));
});

test("la ligne de commande imprime l'empreinte, et sort en 1 sur un lot non livrable", () => {
  const racine = depot();
  const lot = lotVert(racine);
  const chemin = join(racine, "pause.tasklist.json");
  writeFileSync(chemin, JSON.stringify(lot));
  const script = fileURLToPath(new URL("./etat-du-lot.mjs", import.meta.url));
  const empreinte = spawnSync(process.execPath, [script, chemin, "--empreinte"], { cwd: racine, encoding: "utf8" });
  assert.equal(empreinte.stdout.trim(), lot.final.breaker.empreinte);
  assert.equal(spawnSync(process.execPath, [script, chemin], { cwd: racine, encoding: "utf8" }).status, 0);
  lot.steps[0].etat = "rouge";
  writeFileSync(chemin, JSON.stringify(lot));
  const refus = spawnSync(process.execPath, [script, chemin], { cwd: racine, encoding: "utf8" });
  assert.equal(refus.status, 1);
  assert.match(refus.stdout, /S1 rouge/);
});

test("une task list sans le suffixe .tasklist.json est refusée, en nommant le nom qui passe", () => {
  const racine = depot();
  const chemin = join(racine, "pause.json");
  writeFileSync(chemin, JSON.stringify(lotVert(racine)));
  const script = fileURLToPath(new URL("./etat-du-lot.mjs", import.meta.url));
  for (const option of [[], ["--prochaine"], ["--gel", "S1"]]) {
    const refus = spawnSync(process.execPath, [script, chemin, ...option], { cwd: racine, encoding: "utf8" });
    assert.deepEqual(
      { code: refus.status, sortie: refus.stdout },
      { code: 2, sortie: `${chemin}: a task list is named <slug>.tasklist.json, the only name the hooks recognise: rename it to ${join(racine, "pause.tasklist.json")}\n` },
      option.join(" "),
    );
  }
  const sansJson = spawnSync(process.execPath, [script, join(racine, "pause.tasklist")], { cwd: racine, encoding: "utf8" });
  assert.match(sansJson.stdout, /rename it to \S*\/pause\.tasklist\.json\n$/);
});
