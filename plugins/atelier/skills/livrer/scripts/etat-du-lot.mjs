#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { closeSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";

import { depotDe } from "../../../hooks/depots.mjs";
import { lanceDirectement } from "../../../hooks/lancement.mjs";

const AUDIT = ["shortstat", "duplications", "jumelles", "familles", "orphelins"];
const MODES_A_CONTRAT = ["feature", "bug"];
const RISQUES_BREAKES = ["MONEY", "SECURITY", "TENANT"];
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

export const empreinteDeLaStep = (step, racine) => empreinteDes(racine, fichiersDeLaStep(step), `cmd:${step.cmd ?? ""}\n`);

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
        ...(contrat?.valide ? [] : ["contrat non validé par l'humain (cadrage)"]),
        ...(critiqueClose(contrat?.critique, contrat?.critique?.passes, PLAFOND_DU_CONTRAT) ? [] : ["contrat non critiqué CLEAR par le breaker en mode contrat, ni arbitré par l'humain"]),
      ];

const EN_TETE = "^[\\s>❯×✖]*";
const LIAISON_NETTE = "\\(0 ?, ?[\\w$]+\\.[\\w$]+\\)|(?:__vite_ssr_import_\\d+__|__vi_import_\\d+__)\\.[\\w$]+|_[\\w$]+\\.default";
const LIAISON_NUE = "(?:[\\w$]+_\\d+|import_[\\w$]+)\\.[\\w$]+";
const LIAISON_D_IMPORT_ABSENTE = `(?:${LIAISON_NETTE}) is not a (?:function|constructor)|(?:${LIAISON_NUE}) is not a constructor|Class extends value undefined is not a constructor|Element type is invalid: .+ but got: undefined|NG0919: Cannot read @\\w+ metadata`;
const CHARGEMENT = new RegExp(
  `${EN_TETE}(?:ReferenceError|SyntaxError)\\b|${LIAISON_D_IMPORT_ABSENTE}|ERR_MODULE_NOT_FOUND|Cannot find module|Failed to (?:load|resolve)|Transform failed|error TS\\d+`,
  "m",
);
const ASSERTION = new RegExp(
  `${EN_TETE}(?:AssertionError|(?:Error:\\s*)?expect\\((?:[^()]|\\([^()]*\\))*\\)\\.(?:not\\.|resolves\\.|rejects\\.)*to\\w+|Error: Snapshot .+ mismatched|Error: expected number of assertions)`,
  "m",
);

export const causeDuRouge = (journal) => (CHARGEMENT.test(journal) ? "chargement" : ASSERTION.test(journal) ? "assertion" : "inconnue");

const ecartALAttendu = (mode, { exit, cause }) => {
  if (mode === "refactor") return exit === 0 ? null : "la contre-preuve rougit sur la base, le test ne fige pas l'existant";
  if (exit === 0) return "la contre-preuve passe sans le code de la step, le test ne prouve pas la règle";
  return cause === "chargement" ? "la contre-preuve rougit au chargement, pas sur l'assertion de la règle" : null;
};

const geleeSousLaV2 = (step) => !Object.hasOwn(step, "avant") && !step.contre_preuve;

const griefsDeLaContrePreuve = (step, mode, racine) => {
  if ((step.prod ?? []).length === 0 || geleeSousLaV2(step)) return [];
  const { contre_preuve: contrePreuve } = step;
  if (!contrePreuve) return [`${step.id} sans contre-preuve (ETAT <task list> --contre-preuve ${step.id})`];
  const ecart = ecartALAttendu(mode, contrePreuve);
  return [
    ...(ecart === null ? [] : [`${step.id} : ${ecart}`]),
    ...(contrePreuve.empreinte === empreinteDeLaStep(step, racine) ? [] : [`${step.id} a bougé depuis sa contre-preuve`]),
  ];
};

const contenuDe = (racine, chemin) => (chemin && existsSync(join(racine, chemin)) ? readFileSync(join(racine, chemin), "utf8") : "");

const griefsDesRisques = (step, racine) => {
  const risques = (step.risques ?? []).filter((risque) => RISQUES_BREAKES.includes(risque));
  if (risques.length === 0) return [];
  const nommes = `${step.id} ${risques.join("+")}`;
  const proprietes = cheminDe(step.proprietes);
  return [
    ...(!risques.includes("MONEY")
      ? []
      : !proprietes
        ? [`${nommes} sans test de propriétés (fast-check) : bornes, zéro, arrondis, sommes qui se recoupent`]
        : PROPRIETE.test(contenuDe(racine, proprietes))
          ? []
          : [`${step.id} : ${proprietes} ne contient aucune propriété (fast-check)`]),
    ...(step.breaker?.status !== "CLEAR"
      ? [`${nommes} sans breaker CLEAR sur la step`]
      : step.breaker.empreinte === empreinteDeLaStep(step, racine)
        ? []
        : [`${step.id} a bougé depuis le CLEAR de son breaker`]),
  ];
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
      .map((nom) => `${step.id} : fonction neuve ${nom} (${fichier}) sans spec qui l'appelle : une petite spec ferme ses cas limites`);
  });

const griefsDeLaStep = (step, mode, racine, tests, tasklist) => {
  if (step.etat !== "vert") return [`${step.id} ${step.etat ?? "sans état"}`];
  return [
    ...(preuveEcrite(step.preuve) ? [] : [`${step.id} vert sans preuve`]),
    ...(!step.sha_test
      ? [`${step.id} sans sha_test`]
      : step.sha_test === empreinteDuFichier(racine, cheminDe(step.test))
        ? []
        : [`${step.id} : le test a bougé depuis son gel`]),
    ...griefsDeLaContrePreuve(step, mode, racine),
    ...griefsDesRisques(step, racine),
    ...griefsDesSpecs(step, tests, racine, tasklist),
  ];
};

const griefsDeLaFin = (lot, racine) => {
  const { audit, breaker, passes } = lot.final ?? {};
  const manquants = AUDIT.filter((champ) => !audit?.[champ]);
  return [
    ...(manquants.length === 0 ? [] : [`audit incomplet : ${manquants.join(", ")}`]),
    ...(!critiqueClose(breaker, passes, PLAFOND_DU_LOT)
      ? ["breaker sans CLEAR sur l'état final, ni arbitrage de l'humain"]
      : breaker.empreinte === empreinteDuLot(lot, racine)
        ? []
        : ["le lot a bougé depuis le jugement du breaker : relance-le sur le delta"]),
  ];
};

export const griefsDuLivrable = (lot, racine, tasklist) => {
  const tests = testsDuLot(lot, racine);
  return [
    ...griefsDuContrat(lot),
    ...((lot.steps ?? []).length === 0 ? ["aucune step"] : lot.steps.flatMap((step) => griefsDeLaStep(step, lot.mode, racine, tests, tasklist))),
    ...griefsDeLaFin(lot, racine),
  ];
};

const stepEnCours = (lot) => (lot.steps ?? []).find((step) => step.etat !== "vert");

export const phaseDuLot = (lot) => {
  if (griefsDuContrat(lot).length > 0) return "cadrage : contrat à valider puis à critiquer";
  const prochaine = stepEnCours(lot);
  if (prochaine) return `boucle · prochaine step ${prochaine.id} ${prochaine.etat ?? "sans état"} : ${prochaine.must ?? ""}`.trim();
  return "passe finale : audit, breaker, puis le rapport";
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

const encode = (chemin) => (existsSync(chemin) ? readFileSync(chemin).toString("base64") : null);

const ecrireOuRetirer = (chemin, contenu) => (contenu === null ? rmSync(chemin, { force: true }) : writeFileSync(chemin, contenu));

const ecrireLeDocument = (tasklist, document) => {
  for (const step of lotsDuDocument(document).flatMap((lot) => lot.steps ?? []))
    for (const [fichier, avant] of Object.entries(step.avant ?? {}))
      if (avant !== null && !avant.startsWith(PREFIXE_DU_BLOB)) step.avant[fichier] = ranger(tasklist, contenuDAvant(tasklist, avant));
  writeFileSync(tasklist, `${JSON.stringify(document, null, 2)}\n`);
};

const sauvegardeDe = (tasklist) => `${tasklist}.restauration.json`;

const lireLaSauvegarde = (sauvegarde) => {
  const lue = JSON.parse(readFileSync(sauvegarde, "utf8"));
  return Array.isArray(lue) ? { fichiers: lue } : lue;
};

const restaurer = (sauvegarde) => {
  if (!existsSync(sauvegarde)) return [];
  const { fichiers } = lireLaSauvegarde(sauvegarde);
  fichiers.forEach(({ chemin, actuel }) => ecrireOuRetirer(chemin, actuel === null ? null : Buffer.from(actuel, "base64")));
  rmSync(sauvegarde, { force: true });
  return fichiers.map(({ chemin }) => chemin);
};

const vivant = (pid) => {
  try {
    return process.kill(pid, 0);
  } catch (panne) {
    return panne.code === "EPERM";
  }
};

const restaurerUneContrePreuveInterrompue = (tasklist) => {
  const sauvegarde = sauvegardeDe(tasklist);
  if (!existsSync(sauvegarde)) return [];
  const { pid } = lireLaSauvegarde(sauvegarde);
  return pid !== undefined && vivant(pid) ? [] : restaurer(sauvegarde);
};

const stepDe = (document, id) => {
  const lot = lotsDuDocument(document).find((candidat) => (candidat.steps ?? []).some((step) => step.id === id));
  return { lot, step: lot?.steps.find((candidate) => candidate.id === id) };
};

const geler = (chemin, id, racine) => {
  const document = documentDe(chemin);
  const { lot, step } = stepDe(document, id);
  if (!step) return { sortie: `${id} : aucune step de ce nom dans ${chemin}\n`, code: 2 };
  const absent = lot.mode === "refactor" ? undefined : (step.prod ?? []).find((fichier) => !existsSync(join(racine, fichier)));
  if (absent) return { sortie: `${id} : ${absent} n'existe pas : un module neuf se gèle par son squelette exporté qui rend une valeur neutre\n`, code: 2 };
  step.sha_test = empreinteDuFichier(racine, cheminDe(step.test));
  step.avant = Object.fromEntries(
    (step.prod ?? []).map((fichier) => [fichier, existsSync(join(racine, fichier)) ? ranger(chemin, readFileSync(join(racine, fichier))) : null]),
  );
  ecrireLeDocument(chemin, document);
  return { sortie: `${id} gelé : sha_test ${step.sha_test}, état d'avant de ${Object.keys(step.avant).length} fichier(s)\n`, code: 0 };
};

const jouerSurLAvant = (racine, step, tasklist) => {
  const horsDuGel = (step.prod ?? []).find((fichier) => !Object.hasOwn(step.avant, fichier));
  if (horsDuGel) throw new Error(`${horsDuGel} n'est pas dans l'état d'avant de ${step.id} : regèle la step`);
  const sauvegarde = sauvegardeDe(tasklist);
  const prod = step.prod.map((fichier) => ({ chemin: join(racine, fichier), avant: contenuDAvant(tasklist, step.avant[fichier]) }));
  writeFileSync(sauvegarde, JSON.stringify({ pid: process.pid, fichiers: prod.map(({ chemin }) => ({ chemin, actuel: encode(chemin) })) }));
  const journal = join(mkdtempSync(join(tmpdir(), "contre-preuve-")), `${step.id}.log`);
  const sortie = openSync(journal, "w");
  try {
    prod.forEach(({ chemin, avant }) => ecrireOuRetirer(chemin, avant));
    const passage = spawnSync("bash", ["-c", step.cmd], { cwd: racine, stdio: ["ignore", sortie, sortie] });
    return { exit: passage.status, coupure: passage.signal ?? passage.error?.code, journal };
  } finally {
    closeSync(sortie);
    restaurer(sauvegarde);
  }
};

const contrePreuve = (chemin, id, racine) => {
  const document = documentDe(chemin);
  const { lot, step } = stepDe(document, id);
  if (!step) return { sortie: `${id} : aucune step de ce nom dans ${chemin}\n`, code: 2 };
  if (!step.cmd) return { sortie: `${id} : la contre-preuve demande cmd dans la step\n`, code: 2 };
  if (!step.avant) return { sortie: `${id} n'a pas d'état d'avant : la step se gèle par --gel ${id} avant la production\n`, code: 2 };
  let passage;
  try {
    passage = jouerSurLAvant(racine, step, chemin);
  } catch (panne) {
    return { sortie: `${id} contre-preuve impossible : ${panne.message} ; rien n'est touché ni écrit\n`, code: 2 };
  }
  const { exit, coupure, journal } = passage;
  if (exit === null) return { sortie: `${id} contre-preuve : ${step.cmd} coupée par ${coupure} (journal ${journal}) : elle n'est pas jouée, rien n'est écrit\n`, code: 2 };
  const cause = exit === 0 ? null : causeDuRouge(readFileSync(journal, "utf8"));
  step.contre_preuve = { exit, cause, empreinte: empreinteDeLaStep(step, racine) };
  ecrireLeDocument(chemin, document);
  const ecart = ecartALAttendu(lot.mode, step.contre_preuve);
  const rouge =
    cause === null ? "" : `, rouge ${{ chargement: "de chargement", assertion: "d'assertion", inconnue: "de cause inconnue : vérifie qu'il vient de l'assertion de la règle" }[cause]}`;
  return { sortie: `${id} contre-preuve : ${step.cmd} → EXIT=${exit}${rouge} (journal ${journal})${ecart === null ? "" : ` — ${ecart}`}\n`, code: ecart === null ? 0 : 1 };
};

const empreinteDeLId = (lots, id, racine) => {
  const step = lots.flatMap((lot) => lot.steps ?? []).find((candidate) => candidate.id === id);
  return step ? empreinteDeLaStep(step, racine) : `${id} : aucune step de ce nom`;
};

if (lanceDirectement(import.meta.url)) {
  const [chemin, option, id] = process.argv.slice(2);
  const racine = racineDuLot(lotsDe(chemin)[0], chemin, process.cwd());
  const restaures = restaurerUneContrePreuveInterrompue(chemin);
  if (restaures.length > 0) process.stdout.write(`restauré après une contre-preuve interrompue : ${restaures.join(", ")}\n`);
  const commandes = { "--gel": geler, "--contre-preuve": contrePreuve };
  if (Object.hasOwn(commandes, option)) {
    const { sortie, code } = commandes[option](chemin, id, racine);
    process.stdout.write(sortie);
    process.exit(code);
  }
  const lots = lotsDe(chemin);
  if (option === "--empreinte") {
    process.stdout.write(`${id ? empreinteDeLId(lots, id, racine) : lots.map((lot) => empreinteDuLot(lot, racine)).join("\n")}\n`);
  } else if (option === "--prochaine") {
    process.stdout.write(`${lots.map(prochaineDu).join("\n")}\n`);
  } else {
    const griefs = lots.flatMap((lot) => griefsDuLivrable(lot, racine, chemin).map((grief) => `${lot.lot} · ${grief}`));
    process.stdout.write(griefs.length === 0 ? "LIVRABLE\n" : `${griefs.join("\n")}\n`);
    process.exitCode = griefs.length === 0 ? 0 : 1;
  }
}
