#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { closeSync, mkdirSync, mkdtempSync, openSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";

import { depotDe } from "../../../hooks/depots.mjs";
import { lanceDirectement } from "../../../hooks/lancement.mjs";

const AUDIT = ["shortstat", "duplications", "jumelles", "familles", "orphelins"];
const MODES_A_CONTRAT = ["feature", "bug"];
const PROPRIETE = /\bfc\.(?:assert|property|asyncProperty)\b|from\s+["'](?:fast-check|@fast-check\/[\w-]+)["']|@given\(/;
const FLECHE = "→";
const PLAFOND_DU_CONTRAT = 2;
const PLAFOND_DU_LOT = 3;
const LARGEUR_DU_MESSAGE = 100;
const SUFFIXE_DE_TASKLIST = ".tasklist.json";
const USAGE = 'ETAT <task list> [--gel [ids]|--vert [ids]|--regel id|--breaker CLEAR|COUNTEREXAMPLE|ARBITRAGE "<quote>"|--commit|--prochaine]';

export const cheminDe = (reference) => String(reference ?? "").split(" :: ")[0].trim();

const estUnFichier = (chemin) => statSync(chemin, { throwIfNoEntry: false })?.isFile() === true;

const empreinteDuFichier = (racine, chemin) => {
  if (!estUnFichier(join(racine, chemin))) return "absent";
  const contenu = readFileSync(join(racine, chemin));
  return createHash("sha1").update(Buffer.concat([Buffer.from(`blob ${contenu.length}\0`), contenu])).digest("hex");
};

const testsDuCas = (cas) => [cheminDe(cas.test), cheminDe(cas.proprietes)].filter(Boolean);
const testsDuLot = (lot) => [...(lot.specs ?? []), ...(lot.cas ?? []).flatMap(testsDuCas)];
const cheminsDuLot = (lot) => [...new Set([...(lot.fichiers ?? []), ...testsDuLot(lot)])].sort();

const empreinteDuLot = (lot, racine) => {
  const hache = createHash("sha256");
  for (const chemin of cheminsDuLot(lot)) hache.update(`${chemin}:${empreinteDuFichier(racine, chemin)}\n`);
  return hache.digest("hex").slice(0, 16);
};

const dossierDuJuge = (tasklist) => `${tasklist}.juge`;
const etatDuJuge = (tasklist) => {
  try {
    return JSON.parse(readFileSync(join(dossierDuJuge(tasklist), "etat.json"), "utf8"));
  } catch {
    return {};
  }
};

const ranger = (tasklist, contenu) => {
  const empreinte = createHash("sha256").update(contenu).digest("hex");
  mkdirSync(dossierDuJuge(tasklist), { recursive: true });
  writeFileSync(join(dossierDuJuge(tasklist), empreinte), contenu);
  return empreinte;
};
const contenuRange = (tasklist, empreinte) => (empreinte === null ? null : readFileSync(join(dossierDuJuge(tasklist), empreinte)));

const ecrire = (tasklist, lot, etat) => {
  mkdirSync(dossierDuJuge(tasklist), { recursive: true });
  writeFileSync(join(dossierDuJuge(tasklist), "etat.json"), `${JSON.stringify(etat, null, 2)}\n`);
  writeFileSync(tasklist, `${JSON.stringify(lot, null, 2)}\n`);
};

export const supprimerLaTasklist = (tasklist) => [tasklist, dossierDuJuge(tasklist)].forEach((chemin) => rmSync(chemin, { recursive: true, force: true }));

export const lotDe = (chemin) => JSON.parse(readFileSync(chemin, "utf8"));

export const racineDuLot = (lot, tasklist, dossier) => {
  const [ici, voisin] = [dossier, join(dirname(resolve(tasklist)), lot.depot ?? "")].map((candidat) => depotDe(candidat, {}));
  return [ici, voisin].find(({ nom }) => nom === lot.depot)?.racine ?? ici.racine;
};

const commandeDu = (lot, cas) => cas.cmd ?? lot.cmd?.replaceAll("{test}", cheminDe(cas.test));
const etatAuGel = (lot) => (lot.mode === "refactor" ? "fige" : "rouge");
const ecrit = (valeur) => typeof valeur === "string" && valeur.trim() !== "";

const critiqueClose = (critique, plafond) =>
  critique?.status === "CLEAR" || (critique?.status === "COUNTEREXAMPLE" && critique.passes >= plafond && ecrit(critique.arbitrage));

const griefsDesExemples = (lot, cas) => {
  const exemples = cas.exemples ?? [];
  const contreExemples = cas.contre_exemples ?? [];
  return [
    ...(exemples.length === 0 ? [`${cas.id} without an example (input → exact output)`] : []),
    ...(MODES_A_CONTRAT.includes(lot.mode) && contreExemples.length === 0 ? [`${cas.id} without a counterexample (input → what must never come out)`] : []),
    ...[...exemples, ...contreExemples].filter((exemple) => !String(exemple).includes(FLECHE)).map((exemple) => `${cas.id}: "${exemple}" is not written input → output`),
  ];
};

const griefsDuContrat = (lot) => [
  ...(ecrit(lot.objectif) ? [] : ["no objectif: the goal in one sentence"]),
  ...(ecrit(lot.fini_quand) ? [] : ["no fini_quand: the end criterion"]),
  ...(!MODES_A_CONTRAT.includes(lot.mode)
    ? []
    : [
        ...(lot.cadrage?.valide ? [] : ["contract not validated by the human (scoping)"]),
        ...(critiqueClose(lot.cadrage?.critique, PLAFOND_DU_CONTRAT) ? [] : ["contract not criticised CLEAR by the breaker in contract mode, nor arbitrated by the human"]),
      ]),
  ...((lot.cas ?? []).length === 0 ? ["no case"] : lot.cas.flatMap((cas) => griefsDesExemples(lot, cas))),
];

const contenuDe = (racine, chemin) => (chemin && estUnFichier(join(racine, chemin)) ? readFileSync(join(racine, chemin), "utf8") : "");

const griefsDeLArgent = (cas, racine) => {
  if (!(cas.risques ?? []).includes("MONEY")) return [];
  const proprietes = cheminDe(cas.proprietes);
  return !proprietes
    ? [`${cas.id} MONEY without a property test (fast-check): bounds, zero, rounding, sums that cross-check`]
    : PROPRIETE.test(contenuDe(racine, proprietes))
      ? []
      : [`${cas.id}: ${proprietes} contains no property (fast-check)`];
};

const griefsDuCas = (lot, cas, racine, etat) => {
  const vu = etat.cas?.[cas.id];
  if (!vu?.gel) return [`${cas.id} not frozen: --gel`];
  return [
    ...(vu.vert ? [] : [`${cas.id} ${etatAuGel(lot)}: the code, then --vert`]),
    ...(vu.sha_test === empreinteDuFichier(racine, cheminDe(cas.test)) ? [] : [`${cas.id}: the test moved since its freeze: --regel ${cas.id}`]),
    ...(vu.cmd === commandeDu(lot, cas) ? [] : [`${cas.id}: the command moved since its freeze`]),
    ...griefsDeLArgent(cas, racine),
  ];
};

const EXPORT_DE_FONCTION =
  /^export\s+(?:default\s+)?(?:abstract\s+)?(?:async\s+)?(?:function\*?\s+([\w$]+)|class\s+([\w$]+)|const\s+([\w$]+)\s*(?::[^=]+)?=\s*(?:async\b\s*)?(?:function\b|(?:<[^>]*>\s*)?\(|[\w$]+\s*=>))/gm;
const fonctionsExportees = (source) => new Set([...source.matchAll(EXPORT_DE_FONCTION)].map((trouve) => trouve[1] ?? trouve[2] ?? trouve[3]));
const appelee = (nom, tests) => new RegExp(`(?<![\\w$])${nom.replaceAll("$", "\\$")}(?![\\w$])`).test(tests);

const griefsDesSpecs = (lot, racine, tasklist, etat) => {
  const tests = testsDuLot(lot)
    .map((chemin) => contenuDe(racine, chemin))
    .join("\n");
  return Object.entries(etat.avant ?? {}).flatMap(([fichier, empreinte]) => {
    const anciennes = fonctionsExportees(contenuRange(tasklist, empreinte)?.toString("utf8") ?? "");
    return [...fonctionsExportees(contenuDe(racine, fichier))]
      .filter((nom) => !anciennes.has(nom) && !appelee(nom, tests))
      .map((nom) => `new function ${nom} (${fichier}) without a spec that calls it: a small spec in specs closes its edge cases`);
  });
};

const griefsDeLaFin = (lot, racine, etat) => {
  const manquants = AUDIT.filter((champ) => !lot.audit?.[champ]);
  const empreinte = empreinteDuLot(lot, racine);
  return [
    ...(manquants.length === 0 ? [] : [`incomplete audit: ${manquants.join(", ")}`]),
    ...(etat.vert?.empreinte === empreinte ? [] : ["the batch moved since the judge saw every case green: --vert"]),
    ...(!critiqueClose(etat.breaker, PLAFOND_DU_LOT)
      ? ["breaker without CLEAR on the final state, nor the human's arbitration"]
      : etat.breaker.empreinte === empreinte
        ? []
        : ["the batch moved since the breaker's judgement: rerun it on the delta"]),
  ];
};

const ANCIEN_FORMAT = "a task list from before counterproof 4.7 (steps): rewrite it as cases, as boucle.md shows";

export const griefsDuLivrable = (lot, racine, tasklist) => {
  if (lot.steps || lot.lots) return [ANCIEN_FORMAT];
  const etat = etatDuJuge(tasklist);
  return [
    ...griefsDuContrat(lot),
    ...(lot.cas ?? []).flatMap((cas) => griefsDuCas(lot, cas, racine, etat)),
    ...griefsDesSpecs(lot, racine, tasklist, etat),
    ...griefsDeLaFin(lot, racine, etat),
  ];
};

export const phaseDe = (tasklist) => {
  const lot = lotDe(tasklist);
  if (lot.steps || lot.lots) return ANCIEN_FORMAT;
  const contrat = griefsDuContrat(lot);
  if (contrat.length > 0) return `scoping: ${contrat.join("; ")}`;
  const vus = etatDuJuge(tasklist).cas ?? {};
  const aGeler = lot.cas.find((cas) => !vus[cas.id]?.gel);
  if (aGeler) return `loop · write then freeze ${aGeler.id}: ${aGeler.regle}`;
  const aCoder = lot.cas.find((cas) => !vus[cas.id].vert);
  if (aCoder) return `loop · code until ${aCoder.id} is green: ${aCoder.regle}`;
  return "final pass: audit, breaker, then the commit";
};

export const prochaineDe = (tasklist) => {
  const lot = lotDe(tasklist);
  const vus = etatDuJuge(tasklist).cas ?? {};
  const enCours = (lot.cas ?? []).find((cas) => !vus[cas.id]?.vert);
  const phase = phaseDe(tasklist);
  return [`${lot.lot} · ${phase}`, ...(enCours && phase.startsWith("loop") ? [JSON.stringify(enCours, null, 2)] : [])].join("\n");
};

const jouer = (racine, cmd, id) => {
  const journal = join(mkdtempSync(join(tmpdir(), "juge-")), `${id}.log`);
  const sortie = openSync(journal, "w");
  try {
    const passage = spawnSync("bash", ["-c", cmd], { cwd: racine, stdio: ["ignore", sortie, sortie] });
    return { exit: passage.status, coupure: passage.signal ?? passage.error?.code, journal };
  } finally {
    closeSync(sortie);
  }
};

const LIGNE_DE_CHARGEMENT = "^[\\s>❯×✖]*";
const LIAISON_NETTE = "\\(0 ?, ?[\\w$]+\\.[\\w$]+\\)|(?:__vite_ssr_import_\\d+__|__vi_import_\\d+__)\\.[\\w$]+|_[\\w$]+\\.default";
const LIAISON_NUE = "(?:[\\w$]+_\\d+|import_[\\w$]+)\\.[\\w$]+";
const LIAISON_D_IMPORT_ABSENTE = `(?:${LIAISON_NETTE}) is not a (?:function|constructor)|(?:${LIAISON_NUE}) is not a constructor|Class extends value undefined is not a constructor|Element type is invalid: .+ but got: undefined|NG0919: Cannot read @\\w+ metadata`;
const CHARGEMENT = new RegExp(
  `${LIGNE_DE_CHARGEMENT}(?:ReferenceError|SyntaxError)\\b|${LIAISON_D_IMPORT_ABSENTE}|ERR_MODULE_NOT_FOUND|Cannot find module|Failed to (?:load(?! resource)|resolve)|Transform failed|error TS\\d+`,
  "m",
);
const ASSERTION = new RegExp(
  `${LIGNE_DE_CHARGEMENT}(?:AssertionError|(?:Error:\\s*)?expect\\((?:[^()]|\\([^()]*\\))*\\)\\.(?:not\\.|resolves\\.|rejects\\.)*to\\w+|Error: Snapshot .+ mismatched|Error: expected number of assertions)`,
  "m",
);

export const causeDuRouge = (journal) => (CHARGEMENT.test(journal) ? "chargement" : ASSERTION.test(journal) ? "assertion" : "inconnue");

const ROUGES = { chargement: "loading red", assertion: "assertion red", inconnue: "red of unknown cause: check that it comes from the rule's assertion" };

const ecartALAttendu = (mode, { exit, cause }) => {
  if (mode === "refactor") return exit === 0 ? null : "fails on the base, the test does not freeze what exists";
  if (exit === 0) return "passes before the code, the test does not prove the rule";
  return cause === "chargement" ? "fails at loading, not on the rule's assertion: the skeleton does not hold" : null;
};

const verdictDuJeu = (mode, { exit, coupure, journal }, refusDe) => {
  if (exit === null) return { refus: refusDe(`cut by ${coupure} (log ${journal})`), code: 2 };
  const cause = exit === 0 ? null : causeDuRouge(readFileSync(journal, "utf8"));
  const ecart = ecartALAttendu(mode, { exit, cause });
  return ecart === null ? { cause, rouge: cause === null ? "" : `, ${ROUGES[cause]}` } : { refus: refusDe(`${ecart} (log ${journal})`), code: 1 };
};

const casChoisis = (lot, ids) => (ids.length === 0 ? (lot.cas ?? []) : ids.map((id) => lot.cas?.find((cas) => cas.id === id) ?? { id, inconnu: true }));

const parCas = (tasklist, ids, traiter) => {
  const lot = lotDe(tasklist);
  const etat = etatDuJuge(tasklist);
  etat.cas ??= {};
  const lignes = [];
  let code = 0;
  for (const cas of casChoisis(lot, ids)) {
    const issue = cas.inconnu ? { ligne: `${cas.id}: no case of that name in ${tasklist}`, code: 2 } : traiter(lot, cas, etat);
    lignes.push(issue.ligne);
    code = Math.max(code, issue.code);
  }
  return { lot, etat, lignes, code };
};

const avantDu = (lot, racine, tasklist) =>
  Object.fromEntries((lot.fichiers ?? []).map((fichier) => [fichier, estUnFichier(join(racine, fichier)) ? ranger(tasklist, readFileSync(join(racine, fichier))) : null]));

const headDe = (racine) => spawnSync("git", ["-C", racine, "rev-parse", "--short", "HEAD"], { encoding: "utf8" }).stdout?.trim() || null;

const geler = (tasklist, ids, racine) => {
  const { lot, etat, lignes, code } = parCas(tasklist, ids, (lot, cas, etat) => {
    if (etat.cas[cas.id]?.gel) return { ligne: `${cas.id} already frozen: a test touched since goes through --regel ${cas.id}`, code: 0 };
    const cmd = commandeDu(lot, cas);
    if (!cmd) return { ligne: `${cas.id}: the freeze plays a command: give the batch a cmd with {test}, or the case its own cmd`, code: 2 };
    const passage = jouer(racine, cmd, cas.id);
    const verdict = verdictDuJeu(lot.mode, passage, (ecart) => `${cas.id} not frozen: ${cmd} ${ecart}`);
    if (verdict.refus) return { ligne: verdict.refus, code: verdict.code };
    const avant = avantDu(lot, racine, tasklist);
    etat.avant = { ...avant, ...etat.avant };
    etat.cas[cas.id] = { cmd, sha_test: empreinteDuFichier(racine, cheminDe(cas.test)), avant, gel: { exit: passage.exit, cause: verdict.cause } };
    cas.etat = etatAuGel(lot);
    return { ligne: `${cas.id} frozen: ${cmd} → EXIT=${passage.exit}${verdict.rouge} (log ${passage.journal})`, code: 0 };
  });
  const base = etat.base === undefined ? headDe(racine) : undefined;
  if (base !== undefined) etat.base = base;
  ecrire(tasklist, lot, etat);
  return { sortie: [...(base ? [`base ${base}: the audit measures from it`] : []), ...lignes].join("\n"), code };
};

const verdir = (tasklist, ids, racine) => {
  const { lot, etat, lignes, code } = parCas(tasklist, ids, (lot, cas, etat) => {
    const vu = etat.cas[cas.id];
    if (!vu?.gel) return { ligne: `${cas.id} never frozen: --gel before its code`, code: 1 };
    const cmd = commandeDu(lot, cas);
    const retombe = (ligne, code) => {
      delete vu.vert;
      cas.etat = etatAuGel(lot);
      return { ligne, code };
    };
    if (cmd !== vu.cmd) return retombe(`${cas.id}: the command moved since its freeze (${vu.cmd})`, 1);
    if (vu.sha_test !== empreinteDuFichier(racine, cheminDe(cas.test))) return retombe(`${cas.id}: the test moved since its freeze: --regel ${cas.id}`, 1);
    const passage = jouer(racine, cmd, cas.id);
    if (passage.exit === null) return retombe(`${cas.id}: ${cmd} cut by ${passage.coupure} (log ${passage.journal})`, 2);
    if (passage.exit !== 0) return retombe(`${cas.id} still red: ${cmd} → EXIT=${passage.exit} (log ${passage.journal})`, 1);
    vu.vert = { journal: passage.journal };
    cas.etat = "vert";
    const auGel = `EXIT=${vu.gel.exit}${vu.gel.cause ? `, ${ROUGES[vu.gel.cause]}` : ""}`;
    return { ligne: `${cas.id} green: ${cmd} → EXIT=0 (log ${passage.journal}); at the freeze ${auGel}`, code: 0 };
  });
  if ((lot.cas ?? []).every((cas) => etat.cas[cas.id]?.vert)) etat.vert = { empreinte: empreinteDuLot(lot, racine) };
  else delete etat.vert;
  ecrire(tasklist, lot, etat);
  return { sortie: lignes.join("\n"), code };
};

const contenuActuel = (racine, fichier) => (estUnFichier(join(racine, fichier)) ? readFileSync(join(racine, fichier)) : null);
const memeContenu = (a, b) => (a === null || b === null ? a === b : a.equals(b));

const poser = (racine, fichier, contenu) => {
  if (contenu === null) return rmSync(join(racine, fichier), { force: true });
  mkdirSync(dirname(join(racine, fichier)), { recursive: true });
  writeFileSync(join(racine, fichier), contenu);
};

const jouerSurLAvant = (tasklist, racine, cmd, id, avant) => {
  const fichiers = Object.entries(avant).map(([fichier, empreinte]) => ({ fichier, avant: contenuRange(tasklist, empreinte), code: contenuActuel(racine, fichier) }));
  const ecrases = [];
  try {
    for (const { fichier, avant } of fichiers) poser(racine, fichier, avant);
    return { ...jouer(racine, cmd, id), ecrases };
  } finally {
    for (const { fichier, avant, code } of fichiers) {
      if (memeContenu(contenuActuel(racine, fichier), avant)) poser(racine, fichier, code);
      else {
        const copie = join(mkdtempSync(join(tmpdir(), "regel-")), basename(fichier));
        writeFileSync(copie, code ?? "");
        ecrases.push(`${fichier} (the case's code kept in ${copie})`);
      }
    }
  }
};

const regeler = (tasklist, [id], racine) => {
  const { lot, etat, lignes, code } = parCas(tasklist, [id], (lot, cas, etat) => {
    const vu = etat.cas[cas.id];
    if (!vu?.gel) return { ligne: `${cas.id} was never frozen: freeze it with --gel`, code: 2 };
    const cmd = commandeDu(lot, cas);
    const passage = jouerSurLAvant(tasklist, racine, cmd, cas.id, vu.avant);
    if (passage.ecrases.length > 0)
      return { ligne: `${cas.id} not refrozen: ${passage.ecrases.join(", ")} changed during the replay and stayed as found: re-read it, then merge the case's code back`, code: 2 };
    const verdict = verdictDuJeu(lot.mode, passage, (ecart) => `${cas.id} not refrozen: ${cmd} ${ecart}`);
    if (verdict.refus) return { ligne: verdict.refus, code: verdict.code };
    const tardifs = (lot.fichiers ?? []).filter((fichier) => !Object.hasOwn(vu.avant, fichier));
    etat.cas[cas.id] = { ...vu, cmd, sha_test: empreinteDuFichier(racine, cheminDe(cas.test)), gel: { exit: passage.exit, cause: verdict.cause, regel: true }, vert: undefined };
    cas.etat = etatAuGel(lot);
    return {
      ligne: [
        `${cas.id} refrozen: ${cmd} → EXIT=${passage.exit}${verdict.rouge} on the production before the code (log ${passage.journal}): --vert once the code is back`,
        ...tardifs.map((fichier) => `${fichier} joined fichiers after the freeze: replayed as it is now`),
      ].join("\n"),
      code: 0,
    };
  });
  if (code === 0) {
    delete etat.vert;
    ecrire(tasklist, lot, etat);
  }
  return { sortie: lignes.join("\n"), code };
};

const VERDICTS = ["CLEAR", "COUNTEREXAMPLE", "ARBITRAGE"];

const enregistrerLeBreaker = (tasklist, [verdict, arbitrage], racine) => {
  if (!VERDICTS.includes(verdict)) return { sortie: `--breaker ${verdict ?? ""}: the verdict is ${VERDICTS.join(", ")}`, code: 2 };
  const lot = lotDe(tasklist);
  const etat = etatDuJuge(tasklist);
  const empreinte = empreinteDuLot(lot, racine);
  const passes = etat.breaker?.passes ?? 0;
  if (verdict === "COUNTEREXAMPLE") {
    etat.breaker = { status: verdict, passes: passes + 1, empreinte };
    ecrire(tasklist, lot, etat);
    const auPlafond = passes + 1 >= PLAFOND_DU_LOT ? `; at this cap, the class of the remaining counterexamples goes to the human, whose answer is recorded with --breaker ARBITRAGE "<human, date: «answer»>"` : "";
    return { sortie: `breaker pass ${passes + 1} in COUNTEREXAMPLE: each counterexample becomes a case (--gel, the code, --vert), then the breaker on the delta${auPlafond}`, code: 0 };
  }
  if (etat.vert?.empreinte !== empreinte) return { sortie: "the breaker's verdict holds for a state the judge saw all green: --vert on this state first", code: 1 };
  if (verdict === "ARBITRAGE") {
    if (etat.breaker?.status !== "COUNTEREXAMPLE" || passes < PLAFOND_DU_LOT)
      return { sortie: `an arbitration closes the breaker only after its third COUNTEREXAMPLE pass (${passes} so far)`, code: 1 };
    if (!ecrit(arbitrage)) return { sortie: 'an arbitration quotes the human: --breaker ARBITRAGE "<human, date: «answer»>"', code: 1 };
    etat.breaker = { ...etat.breaker, arbitrage, empreinte };
  } else etat.breaker = { status: verdict, passes, empreinte };
  ecrire(tasklist, lot, etat);
  return { sortie: `breaker ${verdict} recorded on the batch as it stands (${empreinte})`, code: 0 };
};

const replier = (texte, largeur) => {
  const lignes = [];
  let ligne = "";
  for (const mot of texte.split(" ")) {
    if (ligne !== "" && `${ligne} ${mot}`.length > largeur) {
      lignes.push(ligne);
      ligne = `  ${mot}`;
    } else ligne = ligne === "" ? mot : `${ligne} ${mot}`;
  }
  return [...lignes, ligne];
};

const TYPES = { feature: "feat", bug: "fix", refactor: "refactor" };

const statutDe = (racine) =>
  new Map(
    spawnSync("git", ["-C", racine, "status", "--porcelain", "--untracked-files=all"], { encoding: "utf8" })
      .stdout.split("\n")
      .filter(Boolean)
      .map((ligne) => [ligne.slice(3).replace(/^.* -> /, ""), ligne.slice(0, 2)]),
  );

const contenuALaTete = (racine, fichier) => {
  const lecture = spawnSync("git", ["-C", racine, "show", `HEAD:${fichier}`]);
  return lecture.status === 0 ? lecture.stdout : null;
};

const committer = (tasklist, racine) => {
  const lot = lotDe(tasklist);
  const griefs = griefsDuLivrable(lot, racine, tasklist);
  if (griefs.length > 0) return { sortie: griefs.map((grief) => `${lot.lot} · ${grief}`).join("\n"), code: 1 };
  const message = join(dossierDuJuge(tasklist), "message.txt");
  const entete = `${TYPES[lot.mode]}(${lot.lot}): ${lot.objectif}`;
  writeFileSync(message, `${[entete, "", ...lot.cas.flatMap((cas) => replier(`- ${cas.id} : ${cas.regle}`, LARGEUR_DU_MESSAGE))].join("\n")}\n`);
  const statut = statutDe(racine);
  const chemins = cheminsDuLot(lot).filter((chemin) => statut.has(chemin));
  const neufs = chemins.filter((chemin) => statut.get(chemin) === "??");
  const dehors = [...statut.keys()].filter((chemin) => !cheminsDuLot(lot).includes(chemin)).sort();
  const avant = etatDuJuge(tasklist).avant ?? {};
  const portes = Object.keys(avant)
    .filter((fichier) => !memeContenu(contenuRange(tasklist, avant[fichier]), contenuALaTete(racine, fichier)))
    .sort();
  return {
    sortie: [
      `message: ${message} — complete it in the repository's words, then check it with its commitlint`,
      ...(entete.length > LARGEUR_DU_MESSAGE ? [`the header is ${entete.length} characters: shorten it`] : []),
      ...(neufs.length > 0 ? [`new files: git add -- ${neufs.join(" ")}`] : []),
      `git commit -F ${message} -- ${chemins.join(" ")}`,
      ...(dehors.length > 0 ? [`left out, changed outside the batch: ${dehors.join(", ")}`] : []),
      ...(portes.length > 0 ? [`carried changes made before the first freeze (a neighbour's?), name them in the message: ${portes.join(", ")}`] : []),
    ].join("\n"),
    code: 0,
  };
};

const juger = (tasklist, racine) => {
  const lot = lotDe(tasklist);
  const griefs = griefsDuLivrable(lot, racine, tasklist);
  return griefs.length === 0 ? { sortie: "LIVRABLE", code: 0 } : { sortie: griefs.map((grief) => `${lot.lot} · ${grief}`).join("\n"), code: 1 };
};

const ACTIONS = {
  "--gel": geler,
  "--vert": verdir,
  "--regel": regeler,
  "--breaker": enregistrerLeBreaker,
  "--commit": (tasklist, _reste, racine) => committer(tasklist, racine),
  "--prochaine": (tasklist) => ({ sortie: prochaineDe(tasklist), code: 0 }),
};

if (lanceDirectement(import.meta.url)) {
  const [chemin, option, ...reste] = process.argv.slice(2);
  let issue;
  if (!chemin.endsWith(SUFFIXE_DE_TASKLIST))
    issue = {
      sortie: `${chemin}: a task list is named <slug>${SUFFIXE_DE_TASKLIST}, the only name the hooks recognise: rename it to ${chemin.replace(/(?:\.tasklist)?(?:\.json)?$/, "")}${SUFFIXE_DE_TASKLIST}`,
      code: 2,
    };
  else if (option !== undefined && !Object.hasOwn(ACTIONS, option)) issue = { sortie: `${option}: unknown option; ${USAGE}`, code: 2 };
  else {
    const racine = racineDuLot(lotDe(chemin), chemin, process.cwd());
    issue = option === undefined ? juger(chemin, racine) : ACTIONS[option](chemin, reste, racine);
  }
  process.stdout.write(`${issue.sortie}\n`);
  process.exitCode = issue.code;
}
