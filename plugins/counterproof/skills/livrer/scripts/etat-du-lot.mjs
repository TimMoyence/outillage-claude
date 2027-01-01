#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { closeSync, mkdirSync, mkdtempSync, openSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";

import { depotDe, profilVersionne } from "../../../hooks/depots.mjs";
import { lanceDirectement } from "../../../hooks/lancement.mjs";

const AUDIT = ["shortstat", "duplications", "jumelles", "familles", "orphelins"];
const MODES_A_CONTRAT = ["feature", "bug"];
const PROPRIETE = /\bfc\.(?:assert|property|asyncProperty)\b|from\s+["'](?:fast-check|@fast-check\/[\w-]+)["']|@given\(/;
const FLECHE = "→";
const PLAFOND_DU_CONTRAT = 2;
const PLAFOND_DU_LOT = 3;
const LARGEUR_DU_MESSAGE = 100;
const SUFFIXE_DE_TASKLIST = ".tasklist.json";
const USAGE = 'ETAT <task list> [--gel [ids]|--vert [ids]|--regel id|--breaker CLEAR|COUNTEREXAMPLE|ARBITRAGE "<quote>"|--grille|--commit|--prochaine]';
const ANCIEN_FORMAT = "a task list from before counterproof 4.7 (steps): rewrite it as lots of cases, as boucle.md shows";
const TOUT_EST_CLOS = "every lot is closed: --commit prints the commit of those git has not seen";

export const cheminDe = (reference) => String(reference ?? "").split(" :: ")[0].trim();

const estUnFichier = (chemin) => statSync(chemin, { throwIfNoEntry: false })?.isFile() === true;

const empreinteDuFichier = (racine, chemin) => {
  if (!estUnFichier(join(racine, chemin))) return "absent";
  const contenu = readFileSync(join(racine, chemin));
  return createHash("sha1").update(Buffer.concat([Buffer.from(`blob ${contenu.length}\0`), contenu])).digest("hex");
};

const testsDuCas = (cas) => [cheminDe(cas.test), cheminDe(cas.proprietes)].filter(Boolean);
const empreinteDesTests = (racine, cas) =>
  testsDuCas(cas)
    .map((fichier) => empreinteDuFichier(racine, fichier))
    .join("+");
const refusDuTestAbsent = (racine, cas, constat) => {
  const absent = testsDuCas(cas).find((fichier) => !estUnFichier(join(racine, fichier)));
  return absent === undefined ? null : { ligne: `${cas.id} ${constat}: its test file ${absent} does not exist, write it first`, code: 2 };
};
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
    const etat = JSON.parse(readFileSync(join(dossierDuJuge(tasklist), "etat.json"), "utf8"));
    return etat.cas && !etat.lots ? { lots: { [tasklistDe(tasklist).lots[0].lot]: etat } } : etat;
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

const ecrire = (tasklist, liste, etat) => {
  mkdirSync(dossierDuJuge(tasklist), { recursive: true });
  writeFileSync(join(dossierDuJuge(tasklist), "etat.json"), `${JSON.stringify(etat, null, 2)}\n`);
  writeFileSync(tasklist, `${JSON.stringify(liste, null, 2)}\n`);
};

export const supprimerLaTasklist = (tasklist) => [tasklist, dossierDuJuge(tasklist)].forEach((chemin) => rmSync(chemin, { recursive: true, force: true }));

const enLots = (liste) => {
  if (!Array.isArray(liste.cas) || liste.steps) return liste;
  const { lot, mode, fichiers, specs, cas, audit, ...reste } = liste;
  return { ...reste, lots: [{ lot, mode, objectif: liste.objectif, fichiers, specs, cas, audit }] };
};

export const tasklistDe = (chemin) => enLots(JSON.parse(readFileSync(chemin, "utf8")));

export const racineDe = (liste, tasklist, dossier) => {
  const [ici, voisin] = [dossier, join(dirname(resolve(tasklist)), liste.depot ?? "")].map((candidat) => depotDe(candidat, {}));
  return [ici, voisin].find(({ nom }) => nom === liste.depot)?.racine ?? ici.racine;
};

const ancienne = (liste) => Boolean(liste.steps || liste.lots?.some((lot) => lot?.steps));
const commandeDu = (liste, cas) => cas.cmd ?? liste.cmd?.replaceAll("{test}", cheminDe(cas.test));
const etatAuGel = (lot) => (lot.mode === "refactor" ? "fige" : "rouge");
const ecrit = (valeur) => typeof valeur === "string" && valeur.trim() !== "";
const doublons = (noms) => [...new Set(noms.filter((nom, rang) => noms.indexOf(nom) !== rang))];
const pluriel = (nombre, mot) => `${nombre} ${mot}${nombre > 1 ? "s" : ""}`;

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

const griefsDuContrat = (liste) => {
  const lots = liste.lots ?? [];
  return [
    ...(ecrit(liste.objectif) ? [] : ["no objectif: the goal in one sentence"]),
    ...(ecrit(liste.fini_quand) ? [] : ["no fini_quand: the end criterion"]),
    ...(!lots.some((lot) => MODES_A_CONTRAT.includes(lot.mode))
      ? []
      : [
          ...(liste.cadrage?.valide ? [] : ["contract not validated by the human (scoping)"]),
          ...(critiqueClose(liste.cadrage?.critique, PLAFOND_DU_CONTRAT) ? [] : ["contract not criticised CLEAR by the breaker in contract mode, nor arbitrated by the human"]),
        ]),
    ...(lots.length === 0 ? ["no lot"] : []),
    ...(lots.every((lot) => ecrit(lot.lot)) ? [] : ["a lot without its name in lot: the name scopes its commit"]),
    ...doublons(lots.map((lot) => lot.lot)).map((nom) => `two lots are named ${nom}: a lot's name scopes its commit`),
    ...doublons(lots.flatMap((lot) => (lot.cas ?? []).map((cas) => cas.id))).map((id) => `two cases are named ${id}: an id names one case`),
    ...lots.flatMap((lot) =>
      [
        ...(ecrit(lot.objectif) ? [] : ["no objectif: what the lot delivers, the header of its commit"]),
        ...((lot.cas ?? []).length === 0 ? ["no case"] : lot.cas.flatMap((cas) => griefsDesExemples(lot, cas))),
      ].map((grief) => `${lot.lot} · ${grief}`),
    ),
  ];
};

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

const griefsDuCas = (liste, lot, cas, racine, vu) => {
  const vuDuCas = vu.cas?.[cas.id];
  if (!vuDuCas?.gel) return [`${cas.id} not frozen: --gel`];
  return [
    ...(vuDuCas.vert ? [] : [`${cas.id} ${etatAuGel(lot)}: the code, then --vert`]),
    ...(vuDuCas.sha_test === empreinteDesTests(racine, cas) ? [] : [`${cas.id}: the test moved since its freeze: --regel ${cas.id}`]),
    ...(vuDuCas.cmd === commandeDu(liste, cas) ? [] : [`${cas.id}: the command moved since its freeze`]),
    ...griefsDeLArgent(cas, racine),
  ];
};

const EXPORT_DE_FONCTION =
  /^export\s+(?:default\s+)?(?:abstract\s+)?(?:async\s+)?(?:function\*?\s+([\w$]+)|class\s+([\w$]+)|const\s+([\w$]+)\s*(?::[^=]+)?=\s*(?:async\b\s*)?(?:function\b|(?:<[^>]*>\s*)?\(|[\w$]+\s*=>))/gm;
const fonctionsExportees = (source) => new Set([...source.matchAll(EXPORT_DE_FONCTION)].map((trouve) => trouve[1] ?? trouve[2] ?? trouve[3]));
const appelee = (nom, tests) => new RegExp(`(?<![\\w$])${nom.replaceAll("$", "\\$")}(?![\\w$])`).test(tests);

const griefsDesSpecs = (lot, racine, tasklist, vu) => {
  const tests = testsDuLot(lot)
    .map((chemin) => contenuDe(racine, chemin))
    .join("\n");
  return Object.entries(vu.avant ?? {}).flatMap(([fichier, empreinte]) => {
    const anciennes = fonctionsExportees(contenuRange(tasklist, empreinte)?.toString("utf8") ?? "");
    return [...fonctionsExportees(contenuDe(racine, fichier))]
      .filter((nom) => !anciennes.has(nom) && !appelee(nom, tests))
      .map((nom) => `new function ${nom} (${fichier}) without a spec that calls it: a small spec in specs closes its edge cases`);
  });
};

const ECRAN = /\.(?:vue|svelte|tsx|jsx|css|scss|sass|less|html)$|\.component\.ts$/;
const FORMATS_D_AVANT_LA_GRILLE = ["telephone", "ordinateur"];
const FORMATS = ["etroit", ...FORMATS_D_AVANT_LA_GRILLE];
const LARGEURS = { etroit: "320", telephone: "375", ordinateur: "1,280" };
const SIGNATURES = ["89504e47", "ffd8ff"];
const estUneImage = (chemin) => estUnFichier(chemin) && SIGNATURES.some((signature) => readFileSync(chemin).subarray(0, 4).toString("hex").startsWith(signature));
const ecransNommes = (lot) => (lot.fichiers ?? []).filter((fichier) => ECRAN.test(fichier));
const ecransLivres = (lot, racine) => ecransNommes(lot).filter((fichier) => estUnFichier(join(racine, fichier)));
const capturesDe = (lot, formats) => formats.flatMap((format) => [lot.captures?.[format] ?? []].flat().map((image) => ({ format, image })));
const contenuDeLImage = (racine, image) => createHash("sha256").update(readFileSync(resolve(racine, image))).digest("hex");
const estUneImageDuLot = (racine, image) => ecrit(image) && estUneImage(resolve(racine, image));

export const griefsDesCaptures = (lot, racine, formats = FORMATS_D_AVANT_LA_GRILLE) => {
  const ecrans = ecransLivres(lot, racine);
  if (ecrans.length === 0) return [];
  const dateDe = (chemin) => statSync(resolve(racine, chemin)).mtimeMs;
  const dernier = ecrans.toSorted((a, b) => dateDe(a) - dateDe(b)).at(-1);
  const captures = capturesDe(lot, formats);
  const lisibles = captures.filter(({ image }) => estUneImageDuLot(racine, image));
  const contenus = new Map(formats === FORMATS ? lisibles.map(({ image }) => [image, contenuDeLImage(racine, image)]) : []);
  const absents = formats.filter((format) => !captures.some((capture) => capture.format === format));
  const memeCapture =
    formats === FORMATS
      ? (a, b) => a.format !== b.format && contenus.get(a.image) === contenus.get(b.image)
      : (a, b) => resolve(racine, a.image) === resolve(racine, b.image);
  const partagees = lisibles.filter((capture, rang) => lisibles.slice(0, rang).some((autre) => memeCapture(autre, capture)));
  return [
    ...(absents.length > 0
      ? [
          `the lot changes a screen without ${absents.map((format) => `captures.${format}`).join(" nor ")}: play its journey in the browser at ${absents.map((format) => LARGEURS[format]).join(" and ")} px, look at each capture, then list its path`,
        ]
      : []),
    ...captures.filter((capture) => !lisibles.includes(capture)).map(({ format, image }) => `captures.${format}: ${ecrit(image) ? image : JSON.stringify(image)} is not an image`),
    ...lisibles.filter(({ image }) => dateDe(image) < dateDe(dernier)).map(({ image }) => `${image} is older than ${dernier}: capture the final screen`),
    ...partagees.map(({ image }) => `${image}: the same capture cannot prove two formats`),
  ];
};

const GENRES_D_ECRAN = ["nouveau", "refonte", "correction"];
const TRAITS = ["police", "structure", "densite"];
const genreDEcran = (lot) => lot.ecran ?? (lot.mode === "feature" ? undefined : "correction");
const traitDe = (direction, trait) =>
  String(direction[trait] ?? "")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();

const griefsDesDirections = (lot, racine) => {
  if (ecransNommes(lot).length === 0) return [];
  const genre = genreDEcran(lot);
  if (!GENRES_D_ECRAN.includes(genre)) return ["ecran: this lot changes a screen: say nouveau, refonte or correction"];
  if (genre === "correction") return [];
  const directions = (Array.isArray(lot.directions) ? lot.directions : []).map((direction) => direction ?? {});
  const titre = (direction) => (ecrit(direction.nom) ? direction.nom : `direction ${directions.indexOf(direction) + 1}`);
  const images = directions.map(({ image }) => image).filter((image) => estUneImageDuLot(racine, image));
  const contenus = images.map((image) => contenuDeLImage(racine, image));
  const { direction: choisie, humain } = lot.choix ?? {};
  return [
    ...(directions.length === 2 || directions.length === 3 ? [] : [`directions: ${directions.length} given, two or three expected`]),
    ...directions.flatMap((direction, rang) => [
      ...(ecrit(direction.nom) ? [] : [`${titre(direction)}: nom is empty`]),
      ...TRAITS.filter((trait) => traitDe(direction, trait) === "").map((trait) => `${titre(direction)}: ${trait} is empty`),
      ...(estUneImageDuLot(racine, direction.image) ? [] : [`${titre(direction)}: ${ecrit(direction.image) ? direction.image : "image"} is not an image`]),
      ...directions
        .slice(rang + 1)
        .filter((autre) => TRAITS.every((trait) => traitDe(direction, trait) === traitDe(autre, trait)))
        .map((autre) => `${titre(direction)} and ${titre(autre)}: same police, structure and densite, they are one direction`),
    ]),
    ...doublons(contenus).map((contenu) => `${images[contenus.indexOf(contenu)]}: the same image cannot show two directions`),
    ...doublons(directions.map(({ nom }) => nom).filter(ecrit)).map((nom) => `${nom}: two directions carry this name`),
    ...(ecrit(humain) ? [] : ["choix: quote the human's answer in choix.humain"]),
    ...(directions.some(({ nom }) => ecrit(nom) && nom === choisie) ? [] : [`choix: ${choisie ?? "nothing"} names none of the directions`]),
  ];
};

const POINTS = JSON.parse(readFileSync(new URL("../../design/references/grille.json", import.meta.url), "utf8")).map(({ point }) => point);
const NOTE = /^(?:oui|non\s*:\s*\S.*)$/s;
const TOURS_ENTRE_DEUX_VERDICTS = 2;

const griefsDesPoints = ({ grille }) =>
  POINTS.filter((point) => !NOTE.test(String(grille?.[point] ?? "").trim())).map((point) =>
    grille?.[point] === undefined ? `grille: ${point} missing` : `grille: ${point} says « ${grille[point]} »: say oui, or non : <reason>`,
  );

const empreinteDeLaFinition = (lot, racine) => {
  const hache = createHash("sha256");
  const ecrans = ecransLivres(lot, racine).map((image) => ({ format: "ecran", image }));
  for (const { format, image } of [...ecrans, ...capturesDe(lot, FORMATS)])
    hache.update(JSON.stringify([format, image, ecrit(image) && estUnFichier(resolve(racine, image)) ? contenuDeLImage(racine, image) : "absent"]));
  return hache.update(JSON.stringify(POINTS.map((point) => lot.grille?.[point] ?? null))).digest("hex").slice(0, 16);
};

const griefsDeLaFinition = (lot, racine, vu) => {
  if (!vu.finition) return griefsDesCaptures(lot, racine);
  const directions = Object.hasOwn(vu, "ecran") && vu.ecran === genreDEcran(lot) ? [] : griefsDesDirections(lot, racine);
  if (ecransLivres(lot, racine).length === 0) return directions;
  if (vu.grille?.empreinte === empreinteDeLaFinition(lot, racine)) return directions;
  return [...directions, ...griefsDesCaptures(lot, racine, FORMATS), ...griefsDesPoints(lot), "the screen, its captures and its grid are not sealed as they stand: --grille"];
};

const commandeDArchitecture = (racine) =>
  String(profilVersionne(racine).architecture ?? "")
    .trim()
    .replace(/^`(.*)`$/, "$1")
    .trim();

const griefDArchitecture = (cmd, { exit, coupure, journal }) =>
  exit === 0 ? null : exit === null ? `architecture: ${cmd} cut by ${coupure} (log ${journal})` : `architecture: ${cmd} → EXIT=${exit} (log ${journal})`;

const griefsDArchitecture = (racine, vu, empreinte) => {
  const cmd = commandeDArchitecture(racine);
  if (cmd === "") return [];
  if (vu.architecture?.cmd !== cmd || vu.architecture.empreinte !== empreinte) return [`architecture: ${cmd} not played on this state: --vert`];
  return [griefDArchitecture(cmd, vu.architecture)].filter(Boolean);
};

const griefsDeLaFin = (lot, racine, vu) => {
  const manquants = AUDIT.filter((champ) => !lot.audit?.[champ]);
  const empreinte = empreinteDuLot(lot, racine);
  return [
    ...(manquants.length === 0 ? [] : [`incomplete audit: ${manquants.join(", ")}`]),
    ...griefsDeLaFinition(lot, racine, vu),
    ...(vu.vert?.empreinte === empreinte ? [] : ["the batch moved since the judge saw every case green: --vert"]),
    ...griefsDArchitecture(racine, vu, empreinte),
    ...(!critiqueClose(vu.breaker, PLAFOND_DU_LOT)
      ? ["breaker without CLEAR on the final state, nor the human's arbitration"]
      : vu.breaker.empreinte === empreinte
        ? []
        : ["the batch moved since the breaker's judgement: rerun it on the delta"]),
  ];
};

const griefsDuLot = (liste, lot, racine, tasklist, vu) =>
  [...(lot.cas ?? []).flatMap((cas) => griefsDuCas(liste, lot, cas, racine, vu)), ...griefsDesSpecs(lot, racine, tasklist, vu), ...griefsDeLaFin(lot, racine, vu)].map(
    (grief) => `${lot.lot} · ${grief}`,
  );

const headDe = (racine) => spawnSync("git", ["-C", racine, "rev-parse", "--short", "HEAD"], { encoding: "utf8" }).stdout?.trim() || null;

const statutDe = (racine) =>
  new Map(
    (spawnSync("git", ["-C", racine, "status", "--porcelain", "--untracked-files=all"], { encoding: "utf8" }).stdout ?? "")
      .split("\n")
      .filter(Boolean)
      .map((ligne) => [ligne.slice(3).replace(/^.* -> /, ""), ligne.slice(0, 2)]),
  );

const gitDe = (racine) =>
  spawnSync("git", ["-C", racine, "rev-parse", "--is-inside-work-tree"], { encoding: "utf8" }).stdout?.trim() === "true" ? { statut: statutDe(racine), tete: headDe(racine) } : null;

const vuDu = (etat, lot) => etat.lots?.[lot.lot] ?? {};
const entame = (etat, lot) => Object.keys(vuDu(etat, lot).cas ?? {}).length > 0;
const commitDe = (lot, vu, git) => vu.commit ?? (cheminsDuLot(lot).some((chemin) => git.statut.has(chemin)) ? null : git.tete);

const suiviDe = (liste, etat, racine) => {
  const lots = liste.lots ?? [];
  const fermes = lots.map((lot, rang) => {
    const { cloture, vert } = vuDu(etat, lot);
    return (
      cloture !== undefined &&
      (lots.slice(rang + 1).some((suivant) => entame(etat, suivant)) || (cloture.empreinte === empreinteDuLot(lot, racine) && vert?.empreinte === cloture.empreinte))
    );
  });
  return { lots, fermes, courant: lots[fermes.indexOf(false)], git: gitDe(racine) };
};

const enAttenteDe = (suivi, etat) => (suivi.git === null ? [] : suivi.lots.filter((lot, rang) => suivi.fermes[rang] && !commitDe(lot, vuDu(etat, lot), suivi.git)));

const observer = (suivi, etat) => {
  if (suivi.git === null) return;
  suivi.lots.forEach((lot, rang) => {
    const vu = vuDu(etat, lot);
    if (suivi.fermes[rang] && !vu.commit) {
      const commit = commitDe(lot, vu, suivi.git);
      if (commit) vu.commit = commit;
    }
  });
};

export const griefsDuLivrable = (liste, racine, tasklist) => {
  if (ancienne(liste)) return [ANCIEN_FORMAT];
  const etat = etatDuJuge(tasklist);
  const suivi = suiviDe(liste, etat, racine);
  return [
    ...griefsDuContrat(liste),
    ...suivi.lots.flatMap((lot, rang) => {
      if (suivi.fermes[rang])
        return suivi.git !== null && !commitDe(lot, vuDu(etat, lot), suivi.git) ? [`${lot.lot} · closed, its commit not seen in git: run the commit --commit printed`] : [];
      if (lot !== suivi.courant) return [`${lot.lot} · to come after ${suivi.courant.lot}: ${pluriel((lot.cas ?? []).length, "case")}`];
      const griefs = griefsDuLot(liste, lot, racine, tasklist, vuDu(etat, lot));
      return griefs.length > 0 ? griefs : [`${lot.lot} · ready: run --commit, which closes it and prints its commit`];
    }),
  ];
};

const phaseDuLot = (lot, vu) => {
  const vus = vu.cas ?? {};
  const aGeler = (lot.cas ?? []).find((cas) => !vus[cas.id]?.gel);
  if (aGeler) return `loop · write then freeze ${aGeler.id}: ${aGeler.regle}`;
  const aCoder = lot.cas.find((cas) => !vus[cas.id].vert);
  if (aCoder) return `loop · code until ${aCoder.id} is green: ${aCoder.regle}`;
  return "final pass: audit, breaker, then --commit";
};

const phaseDuSuivi = (liste, etat, suivi) => {
  const contrat = griefsDuContrat(liste);
  if (contrat.length > 0) return `scoping: ${contrat.join("; ")}`;
  if (suivi.courant) return `${suivi.courant.lot} · ${phaseDuLot(suivi.courant, vuDu(etat, suivi.courant))}`;
  const enAttente = enAttenteDe(suivi, etat);
  return enAttente.length > 0 ? `commit: ${enAttente.map((lot) => lot.lot).join(", ")} wait for their commit, which --commit prints` : "delivered: every lot closed";
};

const ligneDuLot = (lot, rang, etat, suivi) => {
  const vu = vuDu(etat, lot);
  const nombre = (lot.cas ?? []).length;
  if (suivi.fermes[rang]) {
    const commit = suivi.git === null ? null : commitDe(lot, vu, suivi.git);
    return `✓ ${lot.lot} · ${suivi.git === null ? "closed" : commit ? `committed ${commit}` : "closed, commit not seen"}`;
  }
  if (lot === suivi.courant) return `→ ${lot.lot} · ${(lot.cas ?? []).filter((cas) => vu.cas?.[cas.id]?.vert).length}/${nombre} cases green`;
  return `· ${lot.lot} · to come, ${pluriel(nombre, "case")}`;
};

const racineParDefaut = (tasklist) => racineDe(tasklistDe(tasklist), tasklist, process.cwd());

export const phaseDe = (tasklist, racine = racineParDefaut(tasklist)) => {
  const liste = tasklistDe(tasklist);
  if (ancienne(liste)) return ANCIEN_FORMAT;
  const etat = etatDuJuge(tasklist);
  return phaseDuSuivi(liste, etat, suiviDe(liste, etat, racine));
};

export const prochaineDe = (tasklist, racine = racineParDefaut(tasklist)) => {
  const liste = tasklistDe(tasklist);
  if (ancienne(liste)) return ANCIEN_FORMAT;
  const etat = etatDuJuge(tasklist);
  const suivi = suiviDe(liste, etat, racine);
  const phase = phaseDuSuivi(liste, etat, suivi);
  const vus = suivi.courant ? (vuDu(etat, suivi.courant).cas ?? {}) : {};
  const enCours = phase.includes(" · loop · ") ? suivi.courant.cas.find((cas) => !vus[cas.id]?.vert) : undefined;
  return [phase, ...suivi.lots.map((lot, rang) => ligneDuLot(lot, rang, etat, suivi)), ...(enCours ? [JSON.stringify(enCours, null, 2)] : [])].join("\n");
};

export const jouer = (racine, cmd, id) => {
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

const ouvrir = (tasklist, racine) => {
  const liste = tasklistDe(tasklist);
  const etat = etatDuJuge(tasklist);
  const suivi = suiviDe(liste, etat, racine);
  observer(suivi, etat);
  etat.lots ??= {};
  const vu = suivi.courant === undefined ? undefined : (etat.lots[suivi.courant.lot] ??= {});
  return { liste, etat, suivi, lot: suivi.courant, vu };
};

const horsDuLot = (liste, lot, id, tasklist) => {
  const rang = liste.lots.findIndex((autre) => (autre.cas ?? []).some((cas) => cas.id === id));
  if (rang === -1) return `${id}: no case of that name in ${tasklist}`;
  const autre = liste.lots[rang].lot;
  return rang > liste.lots.indexOf(lot) ? `${id} belongs to the lot ${autre}, which opens once ${lot.lot} is closed by --commit` : `${id} belongs to the lot ${autre}, already closed`;
};

const parCas = (tasklist, ids, racine, traiter) => {
  const { liste, etat, lot, vu } = ouvrir(tasklist, racine);
  if (lot === undefined) return { lignes: [TOUT_EST_CLOS], code: 2 };
  vu.cas ??= {};
  const lignes = [];
  let code = 0;
  for (const id of ids.length === 0 ? (lot.cas ?? []).map((cas) => cas.id) : ids) {
    const cas = (lot.cas ?? []).find((candidat) => candidat.id === id);
    const issue = cas === undefined ? { ligne: horsDuLot(liste, lot, id, tasklist), code: 2 } : traiter(liste, lot, cas, vu);
    lignes.push(issue.ligne);
    code = Math.max(code, issue.code);
  }
  return { liste, lot, etat, vu, lignes, code };
};

const avantDu = (lot, racine, tasklist) =>
  Object.fromEntries((lot.fichiers ?? []).map((fichier) => [fichier, estUnFichier(join(racine, fichier)) ? ranger(tasklist, readFileSync(join(racine, fichier))) : null]));

const dejaGele = (vu) => Object.values(vu.cas ?? {}).some(({ gel }) => gel);

const geler = (tasklist, ids, racine) => {
  const ouvert = ouvrir(tasklist, racine);
  const premier = ouvert.lot !== undefined && !dejaGele(ouvert.vu);
  const griefs = premier ? griefsDesDirections(ouvert.lot, racine) : [];
  if (griefs.length > 0) return { sortie: ["nothing frozen:", ...griefs].join("\n"), code: 1 };
  const { liste, lot, etat, vu, lignes, code } = parCas(tasklist, ids, racine, (liste, lot, cas, vu) => {
    if (vu.cas[cas.id]?.gel) return { ligne: `${cas.id} already frozen: a test touched since goes through --regel ${cas.id}`, code: 0 };
    const cmd = commandeDu(liste, cas);
    if (!cmd) return { ligne: `${cas.id}: the freeze plays a command: give the task list a cmd with {test}, or the case its own cmd`, code: 2 };
    const refus = refusDuTestAbsent(racine, cas, "not frozen");
    if (refus) return refus;
    const passage = jouer(racine, cmd, cas.id);
    const verdict = verdictDuJeu(lot.mode, passage, (ecart) => `${cas.id} not frozen: ${cmd} ${ecart}`);
    if (verdict.refus) return { ligne: verdict.refus, code: verdict.code };
    const avant = avantDu(lot, racine, tasklist);
    vu.avant = { ...avant, ...vu.avant };
    vu.cas[cas.id] = { cmd, sha_test: empreinteDesTests(racine, cas), avant, gel: { exit: passage.exit, cause: verdict.cause } };
    cas.etat = etatAuGel(lot);
    return { ligne: `${cas.id} frozen: ${cmd} → EXIT=${passage.exit}${verdict.rouge} (log ${passage.journal})`, code: 0 };
  });
  if (lot === undefined) return { sortie: lignes.join("\n"), code };
  const base = vu.base === undefined ? headDe(racine) : undefined;
  if (base !== undefined) vu.base = base;
  if (premier) Object.assign(vu, { finition: true, ...(ecransNommes(lot).length > 0 ? { ecran: genreDEcran(lot) } : {}) });
  ecrire(tasklist, liste, etat);
  return { sortie: [...(base ? [`base ${base}: the audit measures from it`] : []), ...lignes].join("\n"), code };
};

const verdir = (tasklist, ids, racine) => {
  const { liste, lot, etat, vu, lignes, code } = parCas(tasklist, ids, racine, (liste, lot, cas, vu) => {
    const vuDuCas = vu.cas[cas.id];
    if (!vuDuCas?.gel) return { ligne: `${cas.id} never frozen: --gel before its code`, code: 1 };
    const cmd = commandeDu(liste, cas);
    const retombe = (ligne, code) => {
      delete vuDuCas.vert;
      cas.etat = etatAuGel(lot);
      return { ligne, code };
    };
    if (cmd !== vuDuCas.cmd) return retombe(`${cas.id}: the command moved since its freeze (${vuDuCas.cmd})`, 1);
    if (vuDuCas.sha_test !== empreinteDesTests(racine, cas)) return retombe(`${cas.id}: the test moved since its freeze: --regel ${cas.id}`, 1);
    const passage = jouer(racine, cmd, cas.id);
    if (passage.exit === null) return retombe(`${cas.id}: ${cmd} cut by ${passage.coupure} (log ${passage.journal})`, 2);
    if (passage.exit !== 0) return retombe(`${cas.id} still red: ${cmd} → EXIT=${passage.exit} (log ${passage.journal})`, 1);
    vuDuCas.vert = { journal: passage.journal, empreinte: empreinteDuLot(lot, racine) };
    cas.etat = "vert";
    const auGel = `EXIT=${vuDuCas.gel.exit}${vuDuCas.gel.cause ? `, ${ROUGES[vuDuCas.gel.cause]}` : ""}`;
    return { ligne: `${cas.id} green: ${cmd} → EXIT=0 (log ${passage.journal}); at the freeze ${auGel}`, code: 0 };
  });
  if (lot === undefined) return { sortie: lignes.join("\n"), code };
  const empreinte = empreinteDuLot(lot, racine);
  if ((lot.cas ?? []).every((cas) => vu.cas[cas.id]?.vert?.empreinte === empreinte)) vu.vert = { empreinte };
  else delete vu.vert;
  delete vu.architecture;
  ecrire(tasklist, liste, etat);
  const architecture = commandeDArchitecture(racine);
  if (vu.vert === undefined || architecture === "") return { sortie: lignes.join("\n"), code };
  const passage = jouer(racine, architecture, "architecture");
  vu.architecture = { cmd: architecture, empreinte: vu.vert.empreinte, ...passage };
  ecrire(tasklist, liste, etat);
  const grief = griefDArchitecture(architecture, passage);
  return { sortie: [...lignes, grief ?? `architecture: ${architecture} → EXIT=0 (log ${passage.journal})`].join("\n"), code: Math.max(code, grief === null ? 0 : passage.exit === null ? 2 : 1) };
};

const contenuActuel = (racine, fichier) => (estUnFichier(join(racine, fichier)) ? readFileSync(join(racine, fichier)) : null);
const memeContenu = (a, b) => (a === null || b === null ? a === b : a.equals(b));

const poser = (racine, fichier, contenu) => {
  if (contenu === null) return estUnFichier(join(racine, fichier)) ? rmSync(join(racine, fichier)) : undefined;
  mkdirSync(dirname(join(racine, fichier)), { recursive: true });
  writeFileSync(join(racine, fichier), contenu);
};

const teteDeSonDepot = (racine, fichier) => {
  const dossier = dirname(join(racine, fichier));
  if (spawnSync("git", ["-C", dossier, "rev-parse", "--is-inside-work-tree"], { encoding: "utf8" }).stdout?.trim() !== "true") return undefined;
  const lecture = spawnSync("git", ["-C", dossier, "show", `HEAD:./${basename(fichier)}`]);
  return lecture.status === 0 ? lecture.stdout : null;
};

const jouerSurLAvant = (racine, cmd, id, anciens) => {
  const fichiers = anciens.map(({ fichier, avant }) => ({ fichier, avant, code: contenuActuel(racine, fichier) }));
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
  const { liste, lot, etat, vu, lignes, code } = parCas(tasklist, [id], racine, (liste, lot, cas, vu) => {
    const vuDuCas = vu.cas[cas.id];
    if (!vuDuCas?.gel) return { ligne: `${cas.id} was never frozen: freeze it with --gel`, code: 2 };
    const refus = refusDuTestAbsent(racine, cas, "not refrozen");
    if (refus) return refus;
    const cmd = commandeDu(liste, cas);
    const tardifs = (lot.fichiers ?? []).filter((fichier) => !Object.hasOwn(vuDuCas.avant, fichier));
    const aLaTete = new Map(tardifs.filter((fichier) => !testsDuCas(cas).includes(fichier)).map((fichier) => [fichier, teteDeSonDepot(racine, fichier)]).filter(([, avant]) => avant !== undefined));
    const anciens = [...Object.entries(vuDuCas.avant).map(([fichier, empreinte]) => ({ fichier, avant: contenuRange(tasklist, empreinte) })), ...[...aLaTete].map(([fichier, avant]) => ({ fichier, avant }))];
    const passage = jouerSurLAvant(racine, cmd, cas.id, anciens);
    if (passage.ecrases.length > 0)
      return { ligne: `${cas.id} not refrozen: ${passage.ecrases.join(", ")} changed during the replay and stayed as found: re-read it, then merge the case's code back`, code: 2 };
    const verdict = verdictDuJeu(lot.mode, passage, (ecart) => `${cas.id} not refrozen: ${cmd} ${ecart}`);
    if (verdict.refus) return { ligne: verdict.refus, code: verdict.code };
    vu.cas[cas.id] = { ...vuDuCas, cmd, sha_test: empreinteDesTests(racine, cas), gel: { exit: passage.exit, cause: verdict.cause, regel: true }, vert: undefined };
    cas.etat = etatAuGel(lot);
    return {
      ligne: [
        `${cas.id} refrozen: ${cmd} → EXIT=${passage.exit}${verdict.rouge} on the production before the code (log ${passage.journal}): --vert once the code is back`,
        ...tardifs.map((fichier) => `${fichier} joined fichiers after the freeze: ${aLaTete.has(fichier) ? "replayed from HEAD of its repository" : "replayed as it is now"}`),
      ].join("\n"),
      code: 0,
    };
  });
  if (lot !== undefined && code === 0) {
    delete vu.vert;
    ecrire(tasklist, liste, etat);
  }
  return { sortie: lignes.join("\n"), code };
};

const VERDICTS = ["CLEAR", "COUNTEREXAMPLE", "ARBITRAGE"];

const enregistrerLeBreaker = (tasklist, [verdict, arbitrage], racine) => {
  if (!VERDICTS.includes(verdict)) return { sortie: `--breaker ${verdict ?? ""}: the verdict is ${VERDICTS.join(", ")}`, code: 2 };
  const { liste, etat, lot, vu } = ouvrir(tasklist, racine);
  if (lot === undefined) return { sortie: TOUT_EST_CLOS, code: 2 };
  const empreinte = empreinteDuLot(lot, racine);
  const passes = vu.breaker?.passes ?? 0;
  if (vu.grille) vu.grille.tours = 0;
  if (verdict === "COUNTEREXAMPLE") {
    vu.breaker = { status: verdict, passes: passes + 1, empreinte };
    ecrire(tasklist, liste, etat);
    const auPlafond = passes + 1 >= PLAFOND_DU_LOT ? `; at this cap, the class of the remaining counterexamples goes to the human, whose answer is recorded with --breaker ARBITRAGE "<human, date: «answer»>"` : "";
    return { sortie: `breaker pass ${passes + 1} in COUNTEREXAMPLE: each counterexample becomes a case (--gel, the code, --vert), then the same breaker on the delta${auPlafond}`, code: 0 };
  }
  if (vu.vert?.empreinte !== empreinte) return { sortie: "the breaker's verdict holds for a state the judge saw all green: --vert on this state first", code: 1 };
  if (verdict === "ARBITRAGE") {
    if (vu.breaker?.status !== "COUNTEREXAMPLE" || passes < PLAFOND_DU_LOT)
      return { sortie: `an arbitration closes the breaker only after its third COUNTEREXAMPLE pass (${passes} so far)`, code: 1 };
    if (!ecrit(arbitrage)) return { sortie: 'an arbitration quotes the human: --breaker ARBITRAGE "<human, date: «answer»>"', code: 1 };
    vu.breaker = { ...vu.breaker, arbitrage, empreinte };
  } else vu.breaker = { status: verdict, passes, empreinte };
  ecrire(tasklist, liste, etat);
  return { sortie: `breaker ${verdict} recorded on the batch as it stands (${empreinte})`, code: 0 };
};

const scellerLaGrille = (tasklist, _reste, racine) => {
  const { liste, etat, lot, vu } = ouvrir(tasklist, racine);
  if (lot === undefined) return { sortie: TOUT_EST_CLOS, code: 2 };
  if (!dejaGele(vu)) return { sortie: `${lot.lot}: nothing to seal before the code: --gel first`, code: 1 };
  if (!vu.finition || ecransLivres(lot, racine).length === 0) return { sortie: `${lot.lot}: no grid to seal, the lot changes no screen or was frozen before the grid`, code: 1 };
  const empreinte = empreinteDeLaFinition(lot, racine);
  const tours = vu.grille?.tours ?? 0;
  if (vu.grille?.empreinte === empreinte) return { sortie: `grid already sealed on this state (round ${tours})`, code: 0 };
  const griefs = [...griefsDesCaptures(lot, racine, FORMATS), ...griefsDesPoints(lot)];
  if (griefs.length > 0) return { sortie: ["nothing sealed:", ...griefs].join("\n"), code: 1 };
  if (tours >= TOURS_ENTRE_DEUX_VERDICTS)
    return { sortie: `nothing sealed: ${TOURS_ENTRE_DEUX_VERDICTS} rounds already since the breaker's last verdict; restore the sealed screen, or dispatch the breaker, whose verdict reopens two rounds`, code: 1 };
  vu.grille = { empreinte, tours: tours + 1 };
  ecrire(tasklist, liste, etat);
  return { sortie: `grid sealed on the screen as it stands (${empreinte}), round ${tours + 1} of ${TOURS_ENTRE_DEUX_VERDICTS}`, code: 0 };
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

const contenuALaTete = (racine, fichier) => {
  const lecture = spawnSync("git", ["-C", racine, "show", `HEAD:${fichier}`]);
  return lecture.status === 0 ? lecture.stdout : null;
};

const messageDe = (liste, enAttente) => {
  const regles = (lot) => (lot.cas ?? []).flatMap((cas) => replier(`- ${cas.id} : ${cas.regle}`, LARGEUR_DU_MESSAGE));
  if (enAttente.length === 1) {
    const [lot] = enAttente;
    return [`${TYPES[lot.mode]}(${lot.lot}): ${lot.objectif}`, ...regles(lot)];
  }
  const type = TYPES[Object.keys(TYPES).find((mode) => enAttente.some((lot) => lot.mode === mode))];
  return [`${type}: ${liste.objectif}`, ...enAttente.flatMap((lot, rang) => [...(rang > 0 ? [""] : []), `${lot.lot}: ${lot.objectif}`, ...regles(lot)])];
};

const committer = (tasklist, racine) => {
  const { liste, etat, suivi, lot, vu } = ouvrir(tasklist, racine);
  if (lot !== undefined) {
    const griefs = [...griefsDuContrat(liste), ...griefsDuLot(liste, lot, racine, tasklist, vu)];
    if (griefs.length > 0) return { sortie: griefs.join("\n"), code: 1 };
    vu.cloture = { empreinte: empreinteDuLot(lot, racine) };
    delete vu.commit;
  }
  ecrire(tasklist, liste, etat);
  const enAttente = [...enAttenteDe(suivi, etat), ...(lot === undefined ? [] : [lot])];
  const suivant = lot === undefined ? undefined : liste.lots[liste.lots.indexOf(lot) + 1];
  if (enAttente.length === 0) return { sortie: "every lot is closed and git has seen its commit: nothing left to commit", code: 0 };
  const [entete, ...corps] = messageDe(liste, enAttente);
  const message = join(dossierDuJuge(tasklist), "message.txt");
  writeFileSync(message, `${[entete, "", ...corps].join("\n")}\n`);
  const statut = suivi.git?.statut ?? new Map();
  const tous = [...new Set(enAttente.flatMap((autre) => cheminsDuLot(autre)))].sort();
  const chemins = tous.filter((chemin) => statut.has(chemin));
  const neufs = chemins.filter((chemin) => statut.get(chemin) === "??");
  const dehors = [...statut.keys()].filter((chemin) => !tous.includes(chemin)).sort();
  const avant = Object.assign({}, ...enAttente.map((autre) => vuDu(etat, autre).avant ?? {}).reverse());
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
      ...(suivant === undefined ? [] : [`next lot: ${suivant.lot}, with a new breaker`]),
    ].join("\n"),
    code: 0,
  };
};

const juger = (tasklist, racine) => {
  const griefs = griefsDuLivrable(tasklistDe(tasklist), racine, tasklist);
  return griefs.length === 0 ? { sortie: "LIVRABLE", code: 0 } : { sortie: griefs.join("\n"), code: 1 };
};

const ACTIONS = {
  "--gel": geler,
  "--vert": verdir,
  "--regel": regeler,
  "--breaker": enregistrerLeBreaker,
  "--grille": scellerLaGrille,
  "--commit": (tasklist, _reste, racine) => committer(tasklist, racine),
  "--prochaine": (tasklist, _reste, racine) => ({ sortie: prochaineDe(tasklist, racine), code: 0 }),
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
  else if (ancienne(tasklistDe(chemin))) issue = { sortie: ANCIEN_FORMAT, code: 1 };
  else {
    const racine = racineDe(tasklistDe(chemin), chemin, process.cwd());
    issue = option === undefined ? juger(chemin, racine) : ACTIONS[option](chemin, reste, racine);
  }
  process.stdout.write(`${issue.sortie}\n`);
  process.exitCode = issue.code;
}
