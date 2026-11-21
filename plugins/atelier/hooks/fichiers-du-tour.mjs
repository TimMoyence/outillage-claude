import { existsSync, readFileSync } from "node:fs";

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
export const VERDICT_LIVRE = /Verdict\s*:\s*LIVRÉ/;
export const ETIQUETTE_DE_LA_GARDE = "[garde-de-la-reponse]";
const REFUS_DE_LA_GARDE = (texte) => /^\s*Stop hook feedback/.test(texte) && texte.includes(ETIQUETTE_DE_LA_GARDE);

const ouvreLivrer = (ligne) => {
  const contenu = ligne.message?.content;
  if (ligne.type === "user") return LIVRER_PAR_COMMANDE.test(texteDe(contenu));
  return Array.isArray(contenu) && contenu.some((bloc) => bloc?.type === "tool_use" && bloc.name === "Skill" && LIVRER_PAR_OUTIL.test(bloc.input?.skill ?? ""));
};

export const livrerEnCours = (transcription) => {
  if (!transcription || !existsSync(transcription)) return false;
  let ouvert = false;
  let livre = false;
  for (const brut of readFileSync(transcription, "utf8").split("\n")) {
    let ligne;
    try {
      ligne = JSON.parse(brut);
    } catch {
      continue;
    }
    if (ouvreLivrer(ligne)) [ouvert, livre] = [true, false];
    else if (ligne.type === "assistant" && VERDICT_LIVRE.test(texteDe(ligne.message?.content))) livre = ouvert;
    else if (livre && ouvreUnTour(ligne)) [ouvert, livre] = REFUS_DE_LA_GARDE(texteDe(ligne.message?.content)) ? [true, false] : [false, false];
  }
  return ouvert;
};

export const derniereDemande = (transcription) => {
  if (!transcription || !existsSync(transcription)) return "";
  let demande = "";
  for (const brut of readFileSync(transcription, "utf8").split("\n")) {
    if (!brut.includes('"type":"user"')) continue;
    let ligne;
    try {
      ligne = JSON.parse(brut);
    } catch {
      continue;
    }
    if (!ouvreUnTour(ligne)) continue;
    const texte = texteDe(ligne.message?.content).trim();
    if (texte !== "" && !PAS_DE_L_HUMAIN.test(texte)) demande = texte;
  }
  return demande;
};

export const fichiersDuTour = (transcription) => {
  if (!transcription || !existsSync(transcription)) return [];
  let ecrits = new Set();
  for (const brut of readFileSync(transcription, "utf8").split("\n")) {
    if (!brut.includes('"type":"user"') && !brut.includes('"type":"tool_use"')) continue;
    let ligne;
    try {
      ligne = JSON.parse(brut);
    } catch {
      continue;
    }
    if (ouvreUnTour(ligne)) {
      ecrits = new Set();
      continue;
    }
    if (ligne.type !== "assistant" || !Array.isArray(ligne.message?.content)) continue;
    for (const bloc of ligne.message.content) {
      const chemin = bloc?.input?.file_path ?? bloc?.input?.notebook_path;
      if (bloc?.type === "tool_use" && OUTILS_QUI_ECRIVENT.has(bloc.name) && chemin) ecrits.add(chemin);
    }
  }
  return [...ecrits];
};
