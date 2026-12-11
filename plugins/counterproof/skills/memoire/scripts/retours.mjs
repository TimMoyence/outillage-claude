#!/usr/bin/env node
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

import { identifiantsCherchesParMot } from "../../../hooks/graphe.mjs";
import { commandeDe } from "../../../hooks/fichiers-du-tour.mjs";
import { lanceDirectement, ouVide } from "../../../hooks/lancement.mjs";
import { carnetGlobal } from "./verifier.mjs";

export const JOURS_DE_RETENUE = 14;
const marque = () => join(carnetGlobal(), ".revue-des-retours");
const MOTS = new Set(["non", "faux", "pourquoi", "arrête", "arrete", "stop", "jamais", "encore", "inutile", "horrible", "nul", "no", "wrong", "why", "never", "again"]);
const LOCUTIONS = /tu n'as|tu n’as|je t'ai|je t’ai|on avait dit|n'importe quoi|i told you|you didn't|don't/i;
const REFUS = /\[((?:garde-[a-z-]+)|fin-de-tour)\] (refused|refus)\s*:\s*([^\n]{0,140})/;
const RETOUR_DE_FIN_DE_TOUR = /^\s*Stop hook feedback/;
const REFUS_DE_FIN_DE_TOUR = /\[((?:garde-[a-z-]+)|fin-de-tour)\] ([^\n]{0,140})/g;

export function derniereRevue() {
  try {
    const date = new Date(readFileSync(marque(), "utf8").trim());
    return Number.isNaN(date.getTime()) ? null : date;
  } catch {
    return null;
  }
}

const entreesDe = ouVide(readdirSync);

const texteTape = (contenu) =>
  typeof contenu === "string"
    ? contenu
    : Array.isArray(contenu)
      ? contenu.filter((b) => b?.type === "text").map((b) => b.text ?? "").join("\n")
      : "";

const resultatsEnErreur = (contenu) =>
  Array.isArray(contenu)
    ? contenu
        .filter((b) => b?.type === "tool_result" && b.is_error)
        .map((b) => (Array.isArray(b.content) ? b.content.map((x) => x?.text ?? "").join("\n") : String(b.content ?? "")))
    : [];

const corrige = (texte) => [...texte.toLowerCase().matchAll(/[\p{L}'’]+/gu)].some(([mot]) => MOTS.has(mot)) || LOCUTIONS.test(texte);

const sansCollage = (texte) => texte.replace(/<pasted_content[^>]*>[\s\S]*?<\/pasted_content[^>]*>/g, "…").trim();

const RECHERCHES_DU_GRAPHE = "query|context|impact|detect[-_]changes|trace|cypher|explain|api_impact|route_map|shape_check";
const OUTIL_DU_GRAPHE = new RegExp(`gitnexus__(${RECHERCHES_DU_GRAPHE})$`);
const COMMANDE_DU_GRAPHE = new RegExp(`(gitnexus(@\\S+)?|run\\.cjs)\\s+(${RECHERCHES_DU_GRAPHE})\\b`);
const EDITIONS = new Set(["Edit", "Write", "MultiEdit", "NotebookEdit"]);

const suivreLeGraphe = (compte, session, contenu) => {
  for (const bloc of Array.isArray(contenu) ? contenu : []) {
    if (bloc?.type !== "tool_use" || session.vus.has(bloc.id)) continue;
    session.vus.add(bloc.id);
    const commande = commandeDe(bloc);
    if (OUTIL_DU_GRAPHE.test(bloc.name ?? "") || COMMANDE_DU_GRAPHE.test(commande)) {
      compte.graphe += 1;
      session.grapheVu ||= !session.edite;
    } else if (identifiantsCherchesParMot(commande).length > 0) {
      compte.grepParMot += 1;
    } else if (EDITIONS.has(bloc.name) && !session.edite && !String(bloc.input?.file_path ?? bloc.input?.notebook_path ?? "").endsWith(".md")) {
      session.edite = true;
      compte.editions += 1;
      compte.grapheAvantEdition += session.grapheVu ? 1 : 0;
    }
  }
};

export function retoursDepuis(depuis) {
  const projets = join(homedir(), ".claude", "projects");
  const parProjet = new Map();
  const refus = new Map();
  const corrections = [];
  let transcripts = 0;
  for (const projet of entreesDe(projets)) {
    for (const fichier of entreesDe(join(projets, projet)).filter((f) => f.endsWith(".jsonl"))) {
      const chemin = join(projets, projet, fichier);
      if (statSync(chemin).mtime <= depuis) continue;
      transcripts += 1;
      const compte = parProjet.get(projet) ?? { messages: 0, corrections: 0, interruptions: 0, refusals: 0, graphe: 0, grepParMot: 0, editions: 0, grapheAvantEdition: 0 };
      parProjet.set(projet, compte);
      const session = { vus: new Set(), grapheVu: false, edite: false };
      for (const ligne of readFileSync(chemin, "utf8").split("\n")) {
        let entree;
        try {
          entree = JSON.parse(ligne);
        } catch {
          continue;
        }
        if (entree?.type === "assistant" && !entree.isSidechain) {
          suivreLeGraphe(compte, session, entree.message?.content);
          continue;
        }
        if (entree?.type !== "user" || entree.isSidechain) continue;
        const contenu = entree.message?.content;
        const compter = (forme) => {
          compte.refusals += 1;
          const generique = forme.replace(/`[^`]*`/g, "`…`");
          refus.set(generique, (refus.get(generique) ?? 0) + 1);
        };
        if (entree.isMeta) {
          const retour = texteTape(contenu);
          if (RETOUR_DE_FIN_DE_TOUR.test(retour)) for (const [, garde, texte] of retour.matchAll(REFUS_DE_FIN_DE_TOUR)) compter(`[${garde}] ${texte}`);
          continue;
        }
        for (const resultat of resultatsEnErreur(contenu)) {
          const m = REFUS.exec(resultat);
          if (m) compter(`[${m[1]}] ${m[2]}: ${m[3]}`);
        }
        const texte = texteTape(contenu).trim();
        if (texte === "" || texte.startsWith("<") || texte.startsWith("This session is being continued")) continue;
        if (texte.startsWith("[Request interrupted")) {
          compte.interruptions += 1;
          continue;
        }
        compte.messages += 1;
        const propre = sansCollage(texte);
        if (!corrige(propre)) continue;
        compte.corrections += 1;
        corrections.push({ date: String(entree.timestamp ?? "").slice(0, 10), projet, texte: propre.slice(0, 500).replace(/\n+/g, " ⏎ ") });
      }
    }
  }
  return { transcripts, parProjet, refus, corrections };
}

export function rapport(depuis, { transcripts, parProjet, refus, corrections }) {
  const jour = depuis.toISOString().slice(0, 10);
  if (transcripts === 0) return `No transcript written since ${jour}.`;
  return [
    `# Transcript review since ${jour} (${transcripts} transcripts)`,
    "",
    "## Per project",
    ...[...parProjet]
      .sort((a, b) => b[1].messages - a[1].messages)
      .map(([p, c]) => `- ${p}: ${c.messages} messages, ${c.corrections} corrections, ${c.interruptions} interruptions, ${c.refusals} refusals`),
    "",
    "## GitNexus graph against word search by git grep",
    ...[...parProjet]
      .filter(([, c]) => c.graphe + c.grepParMot > 0)
      .sort((a, b) => b[1].grepParMot - a[1].grepParMot)
      .map(
        ([p, c]) =>
          `- ${p}: ${c.graphe} graph searches, ${c.grepParMot} git grep word searches on an identifier, ${c.grapheAvantEdition}/${c.editions} sessions consulted the graph before their first code edit`,
      ),
    "",
    "## Guard refusals, most frequent first",
    ...[...refus].sort((a, b) => b[1] - a[1]).slice(0, 25).map(([forme, n]) => `- ${n} × ${forme}`),
    "",
    "## The human's corrections",
    ...corrections.sort((a, b) => a.date.localeCompare(b.date)).map(({ date, projet, texte }) => `- ${date} [${projet}] ${texte}`),
  ].join("\n");
}

if (lanceDirectement(import.meta.url)) {
  const depuis = derniereRevue() ?? new Date(Date.now() - JOURS_DE_RETENUE * 86_400_000);
  console.log(rapport(depuis, retoursDepuis(depuis)));
  if (process.argv.includes("--marquer")) {
    mkdirSync(dirname(marque()), { recursive: true });
    writeFileSync(marque(), `${new Date().toISOString()}\n`);
  }
}
