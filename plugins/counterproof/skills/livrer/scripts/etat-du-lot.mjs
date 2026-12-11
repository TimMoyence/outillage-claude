#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { closeSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";

import { depotDe } from "../../../hooks/depots.mjs";
import { lanceDirectement } from "../../../hooks/lancement.mjs";

const AUDIT = ["shortstat", "duplications", "jumelles", "familles", "orphelins"];
const MODES_A_CONTRAT = ["feature", "bug"];
const PROPRIETE = /\bfc\.(?:assert|property|asyncProperty)\b|from\s+["'](?:fast-check|@fast-check\/[\w-]+)["']|@given\(/;

export const cheminDe = (reference) => String(reference ?? "").split(" :: ")[0].trim();

const empreinteDuFichier = (racine, chemin) => {
  if (!existsSync(join(racine, chemin))) return "absent";
  const contenu = readFileSync(join(racine, chemin));
  return createHash("sha1").update(Buffer.concat([Buffer.from(`blob ${contenu.length}\0`), contenu])).digest("hex");
};

const empreinteDes = (racine, chemins, entete = "") => {
  const hache = createHash("sha256").update(entete);
  for (const chemin of [...new Set(chemins)].filter(Boolean).sort()) hache.update(`${chemin}:${empreinteDuFichier(racine, chemin)}\n`);
  return hache.digest("hex").slice(0, 16);
};

const fichiersDeLaStep = (step) => [cheminDe(step.test), cheminDe(step.proprietes), ...(step.prod ?? [])];

export const empreinteDuLot = (lot, racine) =>
  empreinteDes(racine, [...(lot.carte?.prod ?? []), ...(lot.carte?.tests ?? []), ...(lot.steps ?? []).flatMap(fichiersDeLaStep)]);

const preuveEcrite = (preuve) => typeof preuve === "string" && preuve.trim() !== "";

const PLAFOND_DU_CONTRAT = 2;
const PLAFOND_DU_LOT = 3;

const critiqueClose = (breaker, passes, plafond) =>
  breaker?.status === "CLEAR" ||
  (breaker?.status === "COUNTEREXAMPLE" && passes >= plafond && typeof breaker.arbitrage === "string" && breaker.arbitrage.trim() !== "");

export const griefsDuContrat = ({ mode, contrat }) =>
  !MODES_A_CONTRAT.includes(mode)
    ? []
    : [
        ...(contrat?.valide ? [] : ["contract not validated by the human (scoping)"]),
        ...(critiqueClose(contrat?.critique, contrat?.critique?.passes, PLAFOND_DU_CONTRAT) ? [] : ["contract not criticised CLEAR by the breaker in contract mode, nor arbitrated by the human"]),
      ];

const EN_TETE = "^[\\s>❯×✖]*";
const LIAISON_NETTE = "\\(0 ?, ?[\\w$]+\\.[\\w$]+\\)|(?:__vite_ssr_import_\\d+__|__vi_import_\\d+__)\\.[\\w$]+|_[\\w$]+\\.default";
const LIAISON_NUE = "(?:[\\w$]+_\\d+|import_[\\w$]+)\\.[\\w$]+";
const LIAISON_D_IMPORT_ABSENTE = `(?:${LIAISON_NETTE}) is not a (?:function|constructor)|(?:${LIAISON_NUE}) is not a constructor|Class extends value undefined is not a constructor|Element type is invalid: .+ but got: undefined|NG0919: Cannot read @\\w+ metadata`;
const CHARGEMENT = new RegExp(
  `${EN_TETE}(?:ReferenceError|SyntaxError)\\b|${LIAISON_D_IMPORT_ABSENTE}|ERR_MODULE_NOT_FOUND|Cannot find module|Failed to (?:load(?! resource)|resolve)|Transform failed|error TS\\d+`,
  "m",
);
const ASSERTION = new RegExp(
  `${EN_TETE}(?:AssertionError|(?:Error:\\s*)?expect\\((?:[^()]|\\([^()]*\\))*\\)\\.(?:not\\.|resolves\\.|rejects\\.)*to\\w+|Error: Snapshot .+ mismatched|Error: expected number of assertions)`,
  "m",
);

export const causeDuRouge = (journal) => (CHARGEMENT.test(journal) ? "chargement" : ASSERTION.test(journal) ? "assertion" : "inconnue");

const ecartALAttendu = (mode, { exit, cause }) => {
  if (mode === "refactor") return exit === 0 ? null : "fails on the base, the test does not freeze what exists";
  if (exit === 0) return "passes before the step's code, the test does not prove the rule";
  return cause === "chargement" ? "fails at loading, not on the rule's assertion: the skeleton does not hold" : null;
};

const ROUGES = { chargement: "loading red", assertion: "assertion red", inconnue: "red of unknown cause: check that it comes from the rule's assertion" };

const griefsDuGel = (step) => (step.vu_au_gel && step.vu_au_gel.cmd !== step.cmd ? [`${step.id}: the command moved since its freeze`] : []);

const contenuDe = (racine, chemin) => (chemin && existsSync(join(racine, chemin)) ? readFileSync(join(racine, chemin), "utf8") : "");

const griefsDeLArgent = (step, racine) => {
  if (!(step.risques ?? []).includes("MONEY")) return [];
  const proprietes = cheminDe(step.proprietes);
  return !proprietes
    ? [`${step.id} MONEY without a property test (fast-check): bounds, zero, rounding, sums that cross-check`]
    : PROPRIETE.test(contenuDe(racine, proprietes))
      ? []
      : [`${step.id}: ${proprietes} contains no property (fast-check)`];
};

const EXPORT_DE_FONCTION =
  /^export\s+(?:default\s+)?(?:abstract\s+)?(?:async\s+)?(?:function\*?\s+([\w$]+)|class\s+([\w$]+)|const\s+([\w$]+)\s*(?::[^=]+)?=\s*(?:async\b\s*)?(?:function\b|(?:<[^>]*>\s*)?\(|[\w$]+\s*=>))/gm;

const fonctionsExportees = (source) => new Set([...source.matchAll(EXPORT_DE_FONCTION)].map((trouve) => trouve[1] ?? trouve[2] ?? trouve[3]));

const testsDuLot = (lot, racine) =>
  [...new Set([...(lot.carte?.tests ?? []), ...(lot.steps ?? []).flatMap((step) => [cheminDe(step.test), cheminDe(step.proprietes)])])]
    .map((chemin) => contenuDe(racine, chemin))
    .join("\n");

const appelee = (nom, tests) => new RegExp(`(?<![\\w$])${nom.replaceAll("$", "\\$")}(?![\\w$])`).test(tests);

const PREFIXE_DU_BLOB = "blob:";

const dossierDAvant = (tasklist) => `${tasklist}.avant`;

const ranger = (tasklist, contenu) => {
  const empreinte = createHash("sha256").update(contenu).digest("hex");
  mkdirSync(dossierDAvant(tasklist), { recursive: true });
  writeFileSync(join(dossierDAvant(tasklist), empreinte), contenu);
  return `${PREFIXE_DU_BLOB}${empreinte}`;
};

const contenuDAvant = (tasklist, avant) =>
  avant === null
    ? null
    : avant.startsWith(PREFIXE_DU_BLOB)
      ? readFileSync(join(dossierDAvant(tasklist), avant.slice(PREFIXE_DU_BLOB.length)))
      : Buffer.from(avant, "base64");

export const supprimerLaTasklist = (tasklist) => [tasklist, dossierDAvant(tasklist)].forEach((chemin) => rmSync(chemin, { recursive: true, force: true }));

const griefsDesSpecs = (step, tests, racine, tasklist) =>
  Object.entries(step.avant ?? {}).flatMap(([fichier, avant]) => {
    const anciennes = fonctionsExportees(contenuDAvant(tasklist, avant)?.toString("utf8") ?? "");
    return [...fonctionsExportees(contenuDe(racine, fichier))]
      .filter((nom) => !anciennes.has(nom) && !appelee(nom, tests))
      .map((nom) => `${step.id}: new function ${nom} (${fichier}) without a spec that calls it: a small spec closes its edge cases`);
  });

const SANS_ETAT = "no state";

const griefsDeLaStep = (step, racine, tests, tasklist) => {
  if (step.etat !== "vert") return [`${step.id} ${step.etat ?? SANS_ETAT}`];
  return [
    ...(preuveEcrite(step.preuve) ? [] : [`${step.id} vert without evidence`]),
    ...(!step.sha_test
      ? [`${step.id} without sha_test`]
      : step.sha_test === empreinteDuFichier(racine, cheminDe(step.test))
        ? []
        : [`${step.id}: the test moved since its freeze`]),
    ...griefsDuGel(step),
    ...griefsDeLArgent(step, racine),
    ...griefsDesSpecs(step, tests, racine, tasklist),
  ];
};

const griefsDeLaFin = (lot, racine) => {
  const { audit, breaker, passes } = lot.final ?? {};
  const manquants = AUDIT.filter((champ) => !audit?.[champ]);
  return [
    ...(manquants.length === 0 ? [] : [`incomplete audit: ${manquants.join(", ")}`]),
    ...(!critiqueClose(breaker, passes, PLAFOND_DU_LOT)
      ? ["breaker without CLEAR on the final state, nor the human's arbitration"]
      : breaker.empreinte === empreinteDuLot(lot, racine)
        ? []
        : ["the batch moved since the breaker's judgement: rerun it on the delta"]),
  ];
};

export const griefsDuLivrable = (lot, racine, tasklist) => {
  const tests = testsDuLot(lot, racine);
  return [
    ...griefsDuContrat(lot),
    ...((lot.steps ?? []).length === 0 ? ["no step"] : lot.steps.flatMap((step) => griefsDeLaStep(step, racine, tests, tasklist))),
    ...griefsDeLaFin(lot, racine),
  ];
};

const stepEnCours = (lot) => (lot.steps ?? []).find((step) => step.etat !== "vert");

export const phaseDuLot = (lot) => {
  if (griefsDuContrat(lot).length > 0) return "scoping: contract to validate then to criticise";
  const prochaine = stepEnCours(lot);
  if (prochaine) return `loop · next step ${prochaine.id} ${prochaine.etat ?? SANS_ETAT}: ${prochaine.must ?? ""}`.trim();
  return "final pass: audit, breaker, then the report";
};

export const prochaineDu = (lot) => {
  const step = stepEnCours(lot);
  const { avant: _avant, ...sansAvant } = step ?? {};
  return [`${lot.lot} · ${phaseDuLot(lot)}`, ...(step && griefsDuContrat(lot).length === 0 ? [JSON.stringify(sansAvant, null, 2)] : [])].join("\n");
};

const documentDe = (chemin) => JSON.parse(readFileSync(chemin, "utf8"));

const lotsDuDocument = (document) => (Array.isArray(document.lots) ? document.lots : [document]);

export const lotsDe = (chemin) => lotsDuDocument(documentDe(chemin));

export const racineDuLot = (lot, tasklist, dossier) => {
  const [ici, voisin] = [dossier, join(dirname(resolve(tasklist)), lot.depot ?? "")].map((candidat) => depotDe(candidat, {}));
  return [ici, voisin].find(({ nom }) => nom === lot.depot)?.racine ?? ici.racine;
};

const ecrireLeDocument = (tasklist, document) => {
  for (const step of lotsDuDocument(document).flatMap((lot) => lot.steps ?? []))
    for (const [fichier, avant] of Object.entries(step.avant ?? {}))
      if (avant !== null && !avant.startsWith(PREFIXE_DU_BLOB)) step.avant[fichier] = ranger(tasklist, contenuDAvant(tasklist, avant));
  writeFileSync(tasklist, `${JSON.stringify(document, null, 2)}\n`);
};

const stepDe = (document, id) => {
  const lot = lotsDuDocument(document).find((candidat) => (candidat.steps ?? []).some((step) => step.id === id));
  return { lot, step: lot?.steps.find((candidate) => candidate.id === id) };
};

const aucuneStep = (id, chemin) => `${id}: no step of that name${chemin ? ` in ${chemin}` : ""}`;

const jouer = (racine, step) => {
  const journal = join(mkdtempSync(join(tmpdir(), "gel-")), `${step.id}.log`);
  const sortie = openSync(journal, "w");
  try {
    const passage = spawnSync("bash", ["-c", step.cmd], { cwd: racine, stdio: ["ignore", sortie, sortie] });
    return { exit: passage.status, coupure: passage.signal ?? passage.error?.code, journal };
  } finally {
    closeSync(sortie);
  }
};

const refus = (sortie, code = 2) => ({ sortie: `${sortie}\n`, code });

const stepAJouer = (chemin, id) => {
  const document = documentDe(chemin);
  const { lot, step } = stepDe(document, id);
  if (!step) return { refus: refus(aucuneStep(id, chemin)) };
  if (!step.cmd) return { refus: refus(`${id}: the freeze plays cmd, the step has none`) };
  return { document, lot, step };
};

const verdictDuJeu = ({ lot, step }, { exit, coupure, journal }, pas) => {
  if (exit === null) return { refus: refus(`${step.id} ${pas}: ${step.cmd} cut by ${coupure} (log ${journal})`) };
  const cause = exit === 0 ? null : causeDuRouge(readFileSync(journal, "utf8"));
  const ecart = ecartALAttendu(lot.mode, { exit, cause });
  return ecart === null ? { cause, rouge: cause === null ? "" : `, ${ROUGES[cause]}` } : { refus: refus(`${step.id} ${pas}: ${step.cmd} ${ecart} (log ${journal})`, 1) };
};

const geler = (chemin, id, racine) => {
  const jeu = stepAJouer(chemin, id);
  if (jeu.refus) return jeu.refus;
  const { document, lot, step } = jeu;
  const absent = lot.mode === "refactor" ? undefined : (step.prod ?? []).find((fichier) => !existsSync(join(racine, fichier)));
  if (absent) return refus(`${id}: ${absent} does not exist: a new module is frozen through its exported skeleton returning a neutral value`);
  const passage = jouer(racine, step);
  const verdict = verdictDuJeu(jeu, passage, "not frozen");
  if (verdict.refus) return verdict.refus;
  step.sha_test = empreinteDuFichier(racine, cheminDe(step.test));
  step.avant = Object.fromEntries(
    (step.prod ?? []).map((fichier) => [fichier, existsSync(join(racine, fichier)) ? ranger(chemin, readFileSync(join(racine, fichier))) : null]),
  );
  step.vu_au_gel = { exit: passage.exit, cause: verdict.cause, cmd: step.cmd };
  ecrireLeDocument(chemin, document);
  return {
    sortie: `${id} frozen: ${step.cmd} → EXIT=${passage.exit}${verdict.rouge} (log ${passage.journal}); sha_test ${step.sha_test}, before-state of ${Object.keys(step.avant).length} file(s)\n`,
    code: 0,
  };
};

const contenuActuel = (racine, fichier) => (existsSync(join(racine, fichier)) ? readFileSync(join(racine, fichier)) : null);
const memeContenu = (a, b) => (a === null || b === null ? a === b : a.equals(b));

const poser = (racine, fichier, contenu) => {
  if (contenu === null) return rmSync(join(racine, fichier), { force: true });
  mkdirSync(dirname(join(racine, fichier)), { recursive: true });
  writeFileSync(join(racine, fichier), contenu);
};

const jouerSurLAvant = (chemin, racine, step) => {
  const fichiers = Object.entries(step.avant).map(([fichier, avant]) => ({ fichier, avant: contenuDAvant(chemin, avant), code: contenuActuel(racine, fichier) }));
  const ecrases = [];
  try {
    for (const { fichier, avant } of fichiers) poser(racine, fichier, avant);
    return { ...jouer(racine, step), ecrases };
  } finally {
    for (const { fichier, avant, code } of fichiers) {
      if (memeContenu(contenuActuel(racine, fichier), avant)) poser(racine, fichier, code);
      else {
        const copie = join(mkdtempSync(join(tmpdir(), "regel-")), basename(fichier));
        writeFileSync(copie, code ?? "");
        ecrases.push(`${fichier} (the step's code kept in ${copie})`);
      }
    }
  }
};

const regeler = (chemin, id, racine) => {
  const jeu = stepAJouer(chemin, id);
  if (jeu.refus) return jeu.refus;
  const { document, lot, step } = jeu;
  if (!step.vu_au_gel || !step.avant) return refus(`${id} was never frozen: freeze it with --gel`);
  const sansAvant = (step.prod ?? []).find((fichier) => !Object.hasOwn(step.avant, fichier));
  if (sansAvant) return refus(`${id}: ${sansAvant} has no before-state: a file added to prod after the freeze is frozen with --gel before its code`);
  const passage = jouerSurLAvant(chemin, racine, step);
  if (passage.ecrases.length > 0)
    return refus(`${id} not refrozen: ${passage.ecrases.join(", ")} changed during the replay and stayed as found: re-read it, then merge the step's code back`);
  const verdict = verdictDuJeu(jeu, passage, "not refrozen");
  if (verdict.refus) return verdict.refus;
  step.sha_test = empreinteDuFichier(racine, cheminDe(step.test));
  step.vu_au_gel = { exit: passage.exit, cause: verdict.cause, cmd: step.cmd, regel: true };
  step.etat = lot.mode === "refactor" ? "todo" : "rouge";
  step.preuve = null;
  ecrireLeDocument(chemin, document);
  return {
    sortie: `${id} refrozen: ${step.cmd} → EXIT=${passage.exit}${verdict.rouge} on the production before the code (log ${passage.journal}); sha_test ${step.sha_test}: run cmd on the code, then etat vert and preuve\n`,
    code: 0,
  };
};

const SUFFIXE_DE_TASKLIST = ".tasklist.json";

if (lanceDirectement(import.meta.url)) {
  const [chemin, option, id] = process.argv.slice(2);
  if (!chemin.endsWith(SUFFIXE_DE_TASKLIST)) {
    process.stdout.write(
      `${chemin}: a task list is named <slug>${SUFFIXE_DE_TASKLIST}, the only name the hooks recognise: rename it to ${chemin.replace(/(?:\.tasklist)?(?:\.json)?$/, "")}${SUFFIXE_DE_TASKLIST}\n`,
    );
    process.exit(2);
  }
  const racine = racineDuLot(lotsDe(chemin)[0], chemin, process.cwd());
  if (option === "--gel" || option === "--regel") {
    const { sortie, code } = (option === "--gel" ? geler : regeler)(chemin, id, racine);
    process.stdout.write(sortie);
    process.exit(code);
  }
  const lots = lotsDe(chemin);
  if (option === "--empreinte") {
    process.stdout.write(`${lots.map((lot) => empreinteDuLot(lot, racine)).join("\n")}\n`);
  } else if (option === "--prochaine") {
    process.stdout.write(`${lots.map(prochaineDu).join("\n")}\n`);
  } else {
    const griefs = lots.flatMap((lot) => griefsDuLivrable(lot, racine, chemin).map((grief) => `${lot.lot} · ${grief}`));
    process.stdout.write(griefs.length === 0 ? "LIVRABLE\n" : `${griefs.join("\n")}\n`);
    process.exitCode = griefs.length === 0 ? 0 : 1;
  }
}
