import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { causeDuRouge, empreinteDuLot, griefsDuLivrable } from "./etat-du-lot.mjs";

const SCRIPT = fileURLToPath(new URL("./etat-du-lot.mjs", import.meta.url));
const COMMANDE = "node --test heures.test.mjs";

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
        cmd: COMMANDE,
        etat: "vert",
        sha_test: empreinteDe(racine, "heures.test.mjs"),
        avant: { "heures.mjs": null },
        vu_au_gel: mode === "refactor" ? { exit: 0, cause: null, cmd: COMMANDE } : { exit: 1, cause: "assertion", cmd: COMMANDE },
        preuve: "ROUGE … · VERT node --test → EXIT=0",
      },
    ],
    final: {
      audit: { shortstat: "1 file changed", duplications: "dup:ast 0", jumelles: "aucune", familles: "git grep -n 'pause' → 0 autre occurrence", orphelins: "SANS_LECTEUR=0" },
      breaker: { status: "CLEAR", empreinte: null },
    },
  };
  lot.final.breaker.empreinte = empreinteDuLot(lot, racine);
  return lot;
};

const { NODE_TEST_CONTEXT: _contexteDuLanceur, ...HORS_DU_LANCEUR } = process.env;
const etat = (racine, ...args) => spawnSync(process.execPath, [SCRIPT, ...args], { cwd: racine, encoding: "utf8", env: HORS_DU_LANCEUR });
const gelDe = (racine, tasklist) => etat(racine, tasklist, "--gel", "S1");
const stepDe = (tasklist) => JSON.parse(readFileSync(tasklist, "utf8")).steps[0];

const depotAvantLeCode = (testDeLaStep, mode = "bug", production = "export const heures = () => 10;\n") => {
  const racine = realpathSync(mkdtempSync(join(tmpdir(), "gel-")));
  writeFileSync(join(racine, "heures.mjs"), production);
  writeFileSync(join(racine, "heures.test.mjs"), testDeLaStep);
  const lot = {
    lot: "pause",
    mode,
    contrat: { must: ["la pause se déduit"] },
    carte: { prod: ["heures.mjs"], tests: ["heures.test.mjs"] },
    steps: [{ id: "S1", test: "heures.test.mjs :: pause", prod: ["heures.mjs"], cmd: COMMANDE, etat: "vert", preuve: "x" }],
  };
  const tasklist = join(racine, "..", `${racine.split("/").pop()}-pause.tasklist.json`);
  writeFileSync(tasklist, JSON.stringify(lot, null, 2));
  return { racine, tasklist };
};

const depotAvecBase = (testDeLaStep) => {
  const { racine, tasklist } = depotAvantLeCode(testDeLaStep);
  const gel = gelDe(racine, tasklist);
  assert.equal(gel.status, 0, gel.stdout + gel.stderr);
  writeFileSync(join(racine, "heures.mjs"), "export const heures = () => 8;\n");
  return { racine, tasklist };
};

const pasGelee = (tasklist) => {
  const step = stepDe(tasklist);
  assert.deepEqual([step.sha_test, step.avant, step.vu_au_gel], [undefined, undefined, undefined]);
};

const AVANT = "export const heures = () => 10;\n";
const blobDe = (contenu) => createHash("sha256").update(contenu).digest("hex");

test("le gel fige le test et range la production d'avant hors de la task list, sous son empreinte", () => {
  const { racine, tasklist } = depotAvecBase(TEST_DE_LA_REGLE);
  const step = JSON.parse(readFileSync(tasklist, "utf8")).steps[0];
  assert.equal(step.sha_test, empreinteDe(racine, "heures.test.mjs"));
  assert.deepEqual(step.avant, { "heures.mjs": `blob:${blobDe(AVANT)}` });
  assert.equal(readFileSync(join(`${tasklist}.avant`, blobDe(AVANT)), "utf8"), AVANT);
  assert.doesNotMatch(readFileSync(tasklist, "utf8"), new RegExp(Buffer.from(AVANT).toString("base64")));
});

test("une task list qui porte encore ses états d'avant en base64 s'allège au premier gel, sans en perdre aucun", () => {
  const { racine, tasklist } = depotAvantLeCode(TEST_DE_LA_REGLE);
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

test("un rouge de chargement ne se gèle pas : squelette vide ou sans le symbole importé ; un squelette neutre se gèle sur l'assertion", () => {
  for (const squelette of ["", "export const autre = () => 0;\n"]) {
    const { racine, tasklist } = depotAvantLeCode(TEST_DE_LA_REGLE, "bug", squelette);
    const gel = gelDe(racine, tasklist);
    assert.equal(gel.status, 1, `${JSON.stringify(squelette)} : ${gel.stdout}`);
    assert.match(gel.stdout, /S1 not frozen: node --test heures\.test\.mjs fails at loading, not on the rule's assertion/);
    pasGelee(tasklist);
  }
  const { racine, tasklist } = depotAvantLeCode(TEST_DE_LA_REGLE, "bug", "export const heures = () => 0;\n");
  const gel = gelDe(racine, tasklist);
  assert.equal(gel.status, 0, gel.stdout);
  assert.equal(stepDe(tasklist).vu_au_gel.cause, "assertion");
});

test("une ressource que le navigateur ne charge pas est l'effet de la regle, pas un module absent", () => {
  const parcours =
    "  ✘  1 [chromium] › capture.spec.ts:39:7 › chaque capture se charge\n    Error: expect(received).toEqual(expected) // deep equality\n    +     \"chargee\": false,\n    error · Failed to load resource: the server responded with a status of 404 (Not Found) (http://localhost:8090/nouveautes/a.png)\n";
  assert.equal(causeDuRouge(parcours), "assertion");
  assert.equal(causeDuRouge(" FAIL  a.test.ts\nError: Failed to load url ./absent.ts (resolved id: ./absent.ts)\n"), "chargement");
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

test("seul un rouge de chargement bloque le gel : une cause inconnue passe, ecrite et affichee", () => {
  const { racine, tasklist } = depotAvantLeCode(TEST_DE_LA_REGLE);
  avecCommande(tasklist, "echo 'Error: fixture introuvable'; exit 1");
  const gel = gelDe(racine, tasklist);
  assert.equal(gel.status, 0, gel.stdout);
  assert.match(gel.stdout, /red of unknown cause: check that it comes from the rule's assertion/);
  assert.equal(stepDe(tasklist).vu_au_gel.cause, "inconnue");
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

const TEST_DE_LA_REGLE = "import { test } from 'node:test';\nimport assert from 'node:assert/strict';\nimport { heures } from './heures.mjs';\ntest('pause', () => assert.equal(heures(), 8));\n";
const TEST_QUI_PASSE_TOUJOURS = "import { test } from 'node:test';\nimport assert from 'node:assert/strict';\ntest('pause', () => assert.ok(true));\n";

test("le gel joue le test avant le code : il rougit sur l'assertion, le rouge s'écrit, la production n'est pas touchée", () => {
  const { racine, tasklist } = depotAvantLeCode(TEST_DE_LA_REGLE);
  const gel = gelDe(racine, tasklist);
  assert.equal(gel.status, 0, gel.stdout + gel.stderr);
  assert.match(gel.stdout, /S1 frozen: node --test heures\.test\.mjs → EXIT=1, assertion red/);
  assert.equal(readFileSync(join(racine, "heures.mjs"), "utf8"), "export const heures = () => 10;\n");
  assert.deepEqual(stepDe(tasklist).vu_au_gel, { exit: 1, cause: "assertion", cmd: COMMANDE });
});

test("un test qui passe avant le code de la step ne se gèle pas : il ne prouve pas la règle", () => {
  const { racine, tasklist } = depotAvantLeCode(TEST_QUI_PASSE_TOUJOURS);
  const gel = gelDe(racine, tasklist);
  assert.equal(gel.status, 1, gel.stdout);
  assert.match(gel.stdout, /S1 not frozen: node --test heures\.test\.mjs passes before the step's code, the test does not prove the rule/);
  pasGelee(tasklist);
});

const avecCommande = (tasklist, cmd) => {
  const lot = JSON.parse(readFileSync(tasklist, "utf8"));
  lot.steps[0].cmd = cmd;
  writeFileSync(tasklist, JSON.stringify(lot, null, 2));
};

test("une commande verte avant le code mais bavarde n'est pas prise pour un rouge", () => {
  const { racine, tasklist } = depotAvantLeCode(TEST_DE_LA_REGLE);
  avecCommande(tasklist, "head -c 2000000 /dev/zero; exit 0");
  const gel = gelDe(racine, tasklist);
  assert.equal(gel.status, 1, gel.stdout + gel.stderr);
  assert.match(gel.stdout, /passes before the step's code, the test does not prove the rule/);
  pasGelee(tasklist);
});

test("une commande coupee par un signal ne gèle rien", () => {
  const { racine, tasklist } = depotAvantLeCode(TEST_DE_LA_REGLE);
  avecCommande(tasklist, "kill -TERM $$");
  const gel = gelDe(racine, tasklist);
  assert.equal(gel.status, 2, gel.stdout + gel.stderr);
  assert.match(gel.stdout, /cut by SIGTERM/);
  pasGelee(tasklist);
});

test("une step sans commande ne se gèle pas : le gel joue cmd", () => {
  const { racine, tasklist } = depotAvantLeCode(TEST_DE_LA_REGLE);
  avecCommande(tasklist, undefined);
  const gel = gelDe(racine, tasklist);
  assert.equal(gel.status, 2, gel.stdout);
  assert.match(gel.stdout, /S1: the freeze plays cmd, the step has none/);
  pasGelee(tasklist);
});

test("le gel tient sans git : seul bash joue la commande, l'empreinte du test étant celle de git hash-object", () => {
  const { racine, tasklist } = depotAvantLeCode(TEST_DE_LA_REGLE);
  const sansGit = mkdtempSync(join(tmpdir(), "sans-git-"));
  symlinkSync("/bin/bash", join(sansGit, "bash"));
  symlinkSync(process.execPath, join(sansGit, "node"));
  const gel = spawnSync(process.execPath, [SCRIPT, tasklist, "--gel", "S1"], { cwd: racine, encoding: "utf8", env: { ...HORS_DU_LANCEUR, PATH: sansGit } });
  assert.equal(gel.status, 0, gel.stdout + gel.stderr);
  assert.match(gel.stdout, /EXIT=1/);
  assert.equal(stepDe(tasklist).sha_test, empreinteDe(racine, "heures.test.mjs"));
});

test("changer la commande d'une step après son gel la rend caduque", () => {
  const racine = depot();
  const lot = lotVert(racine);
  lot.steps[0].cmd = "true";
  assert.match(griefsDuLivrable(lot, racine).join("\n"), /S1: the command moved since its freeze/);
});

const regelDe = (racine, tasklist) => etat(racine, tasklist, "--regel", "S1");
const CODE = "export const heures = () => 8;\n";
const RETOUCHE = "import { test } from 'node:test';\nimport assert from 'node:assert/strict';\nimport { heures } from './heures.mjs';\n\ntest('pause : la pause se déduit', () => {\n  assert.equal(heures(), 8);\n});\n";

test("un test retouché après son gel se regèle s'il échoue encore sur la production d'avant, puis la production revient", () => {
  const { racine, tasklist } = depotAvecBase(TEST_DE_LA_REGLE);
  const avant = stepDe(tasklist).avant;
  writeFileSync(join(racine, "heures.test.mjs"), RETOUCHE);
  const regel = regelDe(racine, tasklist);
  assert.equal(regel.status, 0, regel.stdout + regel.stderr);
  assert.match(regel.stdout, /S1 refrozen: node --test heures\.test\.mjs → EXIT=1, assertion red on the production before the code/);
  assert.equal(readFileSync(join(racine, "heures.mjs"), "utf8"), CODE);
  const step = stepDe(tasklist);
  assert.equal(step.sha_test, empreinteDe(racine, "heures.test.mjs"));
  assert.deepEqual(step.avant, avant);
  assert.deepEqual([step.etat, step.preuve], ["rouge", null]);
  assert.deepEqual(step.vu_au_gel, { exit: 1, cause: "assertion", cmd: COMMANDE, regel: true });
});

test("un test assoupli après son gel ne se regèle pas : il passe sur la production d'avant", () => {
  const { racine, tasklist } = depotAvecBase(TEST_DE_LA_REGLE);
  const sha = stepDe(tasklist).sha_test;
  writeFileSync(join(racine, "heures.test.mjs"), TEST_QUI_PASSE_TOUJOURS);
  const regel = regelDe(racine, tasklist);
  assert.equal(regel.status, 1, regel.stdout);
  assert.match(regel.stdout, /S1 not refrozen: node --test heures\.test\.mjs passes before the step's code, the test does not prove the rule/);
  assert.equal(readFileSync(join(racine, "heures.mjs"), "utf8"), CODE);
  assert.equal(stepDe(tasklist).sha_test, sha);
});

test("un fichier qu'une voisine écrit pendant le rejeu reste tel qu'elle l'a laissé, et le code de la step est rangé à part", () => {
  const { racine, tasklist } = depotAvecBase(TEST_DE_LA_REGLE);
  const sha = stepDe(tasklist).sha_test;
  writeFileSync(join(racine, "heures.test.mjs"), RETOUCHE);
  const VOISINE = "export const heures = () => 9;\n";
  avecCommande(tasklist, `printf '%s\\n' 'export const heures = () => 9;' > heures.mjs; ${COMMANDE}`);
  const regel = regelDe(racine, tasklist);
  assert.equal(regel.status, 2, regel.stdout);
  const copie = /heures\.mjs \(the step's code kept in (\S+)\) changed during the replay/.exec(regel.stdout)?.[1];
  assert.ok(copie, regel.stdout);
  assert.equal(readFileSync(copie, "utf8"), CODE);
  assert.equal(readFileSync(join(racine, "heures.mjs"), "utf8"), VOISINE);
  assert.equal(stepDe(tasklist).sha_test, sha);
});

test("en refactor, le regel exige le test vert sur l'existant d'avant, et renvoie la step à faire", () => {
  const { racine, tasklist } = depotAvantLeCode(TEST_DE_LA_REGLE, "refactor", CODE);
  assert.equal(gelDe(racine, tasklist).status, 0);
  writeFileSync(join(racine, "heures.mjs"), "export const heures = () => 4 + 4;\n");
  writeFileSync(join(racine, "heures.test.mjs"), RETOUCHE);
  const regel = regelDe(racine, tasklist);
  assert.equal(regel.status, 0, regel.stdout);
  assert.match(regel.stdout, /S1 refrozen: node --test heures\.test\.mjs → EXIT=0 on the production before the code/);
  assert.equal(readFileSync(join(racine, "heures.mjs"), "utf8"), "export const heures = () => 4 + 4;\n");
  assert.equal(stepDe(tasklist).etat, "todo");
});

test("le regel ne vaut que pour une step gelée, sur les fichiers dont le juge garde l'état d'avant", () => {
  const jamais = depotAvantLeCode(TEST_DE_LA_REGLE);
  const refus = regelDe(jamais.racine, jamais.tasklist);
  assert.equal(refus.status, 2);
  assert.match(refus.stdout, /S1 was never frozen: freeze it with --gel/);
  const { racine, tasklist } = depotAvecBase(TEST_DE_LA_REGLE);
  const lot = JSON.parse(readFileSync(tasklist, "utf8"));
  lot.steps[0].prod.push("pause.mjs");
  writeFileSync(tasklist, JSON.stringify(lot, null, 2));
  writeFileSync(join(racine, "pause.mjs"), "export const pause = 1;\n");
  const sansAvant = regelDe(racine, tasklist);
  assert.equal(sansAvant.status, 2);
  assert.match(sansAvant.stdout, /S1: pause\.mjs has no before-state: a file added to prod after the freeze is frozen with --gel before its code/);
});

test("le code écrit après le gel ne rend pas la step caduque : seul le breaker juge le lot qui bouge", () => {
  const racine = depot();
  const lot = lotVert(racine);
  writeFileSync(join(racine, "heures.mjs"), "export const heures = () => 9;\n");
  assert.deepEqual(griefsDuLivrable(lot, racine), ["the batch moved since the breaker's judgement: rerun it on the delta"]);
});

test("une step gelée avant que le gel ne joue le test reste jugée sur son test figé", () => {
  const racine = depot();
  for (const ancienne of [{ contre_preuve: { exit: 1, cause: "assertion", empreinte: "0" } }, {}]) {
    const lot = lotVert(racine);
    delete lot.steps[0].vu_au_gel;
    Object.assign(lot.steps[0], ancienne);
    assert.deepEqual(griefsDuLivrable(lot, racine), [], JSON.stringify(ancienne));
  }
});

test("en refactor, le gel exige le test vert sur l'existant : il le fige", () => {
  const vert = depotAvantLeCode(TEST_DE_LA_REGLE, "refactor", "export const heures = () => 8;\n");
  assert.equal(gelDe(vert.racine, vert.tasklist).status, 0);
  assert.deepEqual(stepDe(vert.tasklist).vu_au_gel, { exit: 0, cause: null, cmd: COMMANDE });
  const rouge = depotAvantLeCode(TEST_DE_LA_REGLE, "refactor");
  const gel = gelDe(rouge.racine, rouge.tasklist);
  assert.equal(gel.status, 1, gel.stdout);
  assert.match(gel.stdout, /S1 not frozen: node --test heures\.test\.mjs fails on the base, the test does not freeze what exists/);
  pasGelee(rouge.tasklist);
});

test("une step MONEY porte un test de proprietes, et le breaker final suffit à la juger", () => {
  const racine = depot();
  const lot = lotVert(racine);
  const step = lot.steps[0];
  step.risques = ["MONEY"];
  assert.deepEqual(griefsDuLivrable(lot, racine), ["S1 MONEY without a property test (fast-check): bounds, zero, rounding, sums that cross-check"]);
  writeFileSync(join(racine, "heures.prop.test.mjs"), "test('somme', () => {});\n");
  step.proprietes = "heures.prop.test.mjs :: somme";
  assert.match(griefsDuLivrable(lot, racine).join("\n"), /heures\.prop\.test\.mjs contains no property/);
  writeFileSync(join(racine, "heures.prop.test.mjs"), "import fc from 'fast-check';\ntest('somme', () => fc.assert(fc.property(fc.nat(), (n) => n >= 0)));\n");
  lot.final.breaker.empreinte = empreinteDuLot(lot, racine);
  assert.deepEqual(griefsDuLivrable(lot, racine), []);
});

test("une step SECURITY ou TENANT ne demande rien de plus : le breaker final juge tout le lot", () => {
  const racine = depot();
  const lot = lotVert(racine);
  lot.steps[0].risques = ["SECURITY", "TENANT"];
  assert.deepEqual(griefsDuLivrable(lot, racine), []);
});

test("le juge se joue dans le dépôt que nomme la task list, même lancé depuis son dossier parent", () => {
  const racine = depot();
  const tasklist = join(dirname(racine), `${basename(racine)}-pause.tasklist.json`);
  writeFileSync(tasklist, JSON.stringify({ ...lotVert(racine), depot: basename(racine) }));
  assert.equal(etat(dirname(racine), tasklist).stdout, "LIVRABLE\n");
  writeFileSync(join(racine, "heures.mjs"), "export const heures = () => 9;\n");
  assert.match(etat(dirname(racine), tasklist).stdout, /the batch moved since the breaker's judgement/);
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
