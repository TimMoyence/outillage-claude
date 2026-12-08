import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const OUTILS_QUI_ECRIVENT = new Set(["Edit", "Write", "MultiEdit", "NotebookEdit"]);

const ouvreUnTour = (ligne) => {
  if (ligne.type !== "user" || ligne.isMeta || ligne.isCompactSummary) return false;
  const contenu = ligne.message?.content;
  if (typeof contenu === "string") return true;
  return Array.isArray(contenu) && !contenu.some((bloc) => bloc?.type === "tool_result");
};

export const transcriptionDe = (entree) => entree.agent_transcript_path ?? entree.transcript_path;

const PAS_DE_L_HUMAIN = /^\s*(?:<|\[|Another Claude session sent a message|Stop hook feedback)/;

const texteDe = (contenu) =>
  typeof contenu === "string"
    ? contenu
    : (contenu ?? []).filter((bloc) => bloc?.type === "text").map((bloc) => bloc.text).join("\n");

const LIVRER_PAR_COMMANDE = /<command-name>\/(?:[\w-]+:)?livrer<\/command-name>/;
const LIVRER_PAR_OUTIL = /^(?:[\w-]+:)?livrer$/;
const titre = (mots) => {
  const motif = new RegExp(`^#{1,3}[ \\t]+(?:${mots})(?![\\p{L}\\p{N}])`, "mu");
  return (texte) => motif.test(texte.replace(/```[\s\S]*?```/g, " "));
};
const EN_TITRE = "(?=[ \\t]*(?:[—–:-]|$))";
export const annonceLivre = titre(`Livré|Delivered${EN_TITRE}`);
export const annonceUnVerdict = titre(`Livré|Bloqué|Delivered${EN_TITRE}|Blocked${EN_TITRE}`);
export const ETIQUETTE_DE_LA_GARDE = "[garde-de-la-reponse]";
const REFUS_DE_LA_GARDE = (texte) => /^\s*Stop hook feedback/.test(texte) && texte.includes(ETIQUETTE_DE_LA_GARDE);

const ouvreLivrer = (ligne) => {
  if (ligne.type === "user") return LIVRER_PAR_COMMANDE.test(texteDe(ligne.message?.content));
  return outilsDe(ligne).some((bloc) => bloc.name === "Skill" && LIVRER_PAR_OUTIL.test(bloc.input?.skill ?? ""));
};

const lignesDe = (transcription, retenue = () => true) => {
  if (!transcription || !existsSync(transcription)) return [];
  return readFileSync(transcription, "utf8")
    .split("\n")
    .filter(retenue)
    .flatMap((brut) => {
      try {
        return [JSON.parse(brut)];
      } catch {
        return [];
      }
    });
};

const outilsDe = (ligne) =>
  ligne.type === "assistant" && Array.isArray(ligne.message?.content) ? ligne.message.content.filter((bloc) => bloc?.type === "tool_use") : [];

const cheminEcrit = (bloc) => (OUTILS_QUI_ECRIVENT.has(bloc.name) ? bloc.input?.file_path ?? bloc.input?.notebook_path : undefined);

export const livrerEnCours = (transcription) => {
  let ouvert = false;
  let livre = false;
  for (const ligne of lignesDe(transcription)) {
    if (ouvreLivrer(ligne)) [ouvert, livre] = [true, false];
    else if (ligne.type === "assistant" && annonceLivre(texteDe(ligne.message?.content))) livre = ouvert;
    else if (livre && ouvreUnTour(ligne)) [ouvert, livre] = REFUS_DE_LA_GARDE(texteDe(ligne.message?.content)) ? [true, false] : [false, false];
  }
  return ouvert;
};

export const derniereDemande = (transcription) => {
  let demande = "";
  for (const ligne of lignesDe(transcription, (brut) => brut.includes('"type":"user"'))) {
    if (!ouvreUnTour(ligne)) continue;
    const texte = texteDe(ligne.message?.content).trim();
    if (texte !== "" && !PAS_DE_L_HUMAIN.test(texte)) demande = texte;
  }
  return demande;
};

const TASKLIST = /[^\s"'`=]+\.tasklist\.json/g;
const JUGE = "etat-du-lot.mjs";
const LECTURE_SEULE = /^[^;&|\n]*\s--(?:prochaine|empreinte)(?![\w-])/;

const jugeOuEcrit = (commande) => commande.split(JUGE).slice(1).some((appel) => !LECTURE_SEULE.test(appel));

const tasklistsTenues = (bloc) => {
  const ecrit = cheminEcrit(bloc);
  if (ecrit !== undefined) return ecrit.endsWith(".tasklist.json") ? [ecrit] : [];
  const commande = bloc.name === "Bash" ? String(bloc.input?.command ?? "") : "";
  return jugeOuEcrit(commande) ? commande.match(TASKLIST) ?? [] : [];
};

export const tasklistsDeLaSession = (transcription, depuis = process.cwd()) => {
  const tenues = lignesDe(transcription, (brut) => brut.includes(".tasklist.json"))
    .flatMap(outilsDe)
    .flatMap(tasklistsTenues)
    .map((chemin) => resolve(depuis, chemin));
  return [...new Set(tenues)].filter((chemin) => existsSync(chemin));
};

export const fichiersDuTour = (transcription) => {
  let ecrits = new Set();
  for (const ligne of lignesDe(transcription, (brut) => brut.includes('"type":"user"') || brut.includes('"type":"tool_use"'))) {
    if (ouvreUnTour(ligne)) ecrits = new Set();
    else for (const chemin of outilsDe(ligne).map(cheminEcrit).filter(Boolean)) ecrits.add(chemin);
  }
  return [...ecrits];
};
