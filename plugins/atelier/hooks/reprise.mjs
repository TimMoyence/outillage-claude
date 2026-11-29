#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

import { lotsDe, phaseDuLot, prochaineDu } from "../skills/livrer/scripts/etat-du-lot.mjs";
import { depotDe } from "./depots.mjs";
import { tasklistsDeLaSession, transcriptionDe } from "./fichiers-du-tour.mjs";
import { lanceDirectement } from "./lancement.mjs";
import { initialiserLesReglages, reglagesDe } from "./reglages.mjs";

const lotsDu = (chemin) => {
  try {
    return lotsDe(chemin);
  } catch {
    return [];
  }
};

const lister = (dossier) => {
  try {
    return readdirSync(dossier).filter((fichier) => fichier.endsWith(".tasklist.json"));
  } catch {
    return [];
  }
};

const dossiersDeLivrer = (racine) => {
  try {
    return readFileSync(join(racine, ".claude", "livrer.md"), "utf8")
      .split("\n")
      .filter((ligne) => /task ?list/i.test(ligne))
      .flatMap((ligne) => [...ligne.matchAll(/`([^`\s]+\/)`/g)].map(([, dossier]) => resolve(racine, dossier)));
  } catch {
    return [];
  }
};

const depotsVoisinsPlusLongs = (parent, nom) => {
  try {
    return readdirSync(parent, { withFileTypes: true })
      .filter((entree) => entree.isDirectory() && entree.name.startsWith(`${nom}-`))
      .map((entree) => entree.name);
  } catch {
    return [];
  }
};

const tasklistsOuvertes = (racine, nom) => {
  if (!nom) return [];
  const parent = dirname(racine);
  const voisins = depotsVoisinsPlusLongs(parent, nom);
  const duDepot = (fichier) => (lot) => (lot.depot ? lot.depot === nom : !voisins.some((voisin) => fichier.startsWith(`${voisin}-`)));
  const candidats = [
    ...lister(parent)
      .filter((fichier) => fichier.startsWith(`${nom}-`))
      .map((fichier) => ({ chemin: join(parent, fichier), garde: duDepot(fichier) })),
    ...dossiersDeLivrer(racine).flatMap((dossier) => lister(dossier).map((fichier) => ({ chemin: join(dossier, fichier), garde: () => true }))),
  ];
  return candidats
    .sort((a, b) => a.chemin.localeCompare(b.chemin))
    .flatMap(({ chemin, garde }) => lotsDu(chemin).filter(garde).map((lot) => `- ${chemin} · lot ${lot.lot} (${lot.mode}) · ${phaseDuLot(lot)}`));
};

const grapheDu = (racine) => {
  let statut;
  try {
    statut = JSON.parse(spawnSync("gitnexus", ["status", "--json"], { cwd: racine, encoding: "utf8", timeout: 5000 }).stdout);
  } catch {
    return [];
  }
  if (!statut?.status) return [];
  const derive =
    statut.contentDrift?.status === "drifted"
      ? `, ${Object.values(statut.contentDrift.counts ?? {}).reduce((somme, n) => somme + n, 0)} fichiers modifiés depuis l'index`
      : "";
  const etat =
    statut.status === "up-to-date"
      ? "à jour"
      : `en retard (indexé à ${statut.index?.commit?.slice(0, 7)}, HEAD ${statut.current?.commit?.slice(0, 7)}${derive}) : \`gitnexus analyze --index-only --embeddings 0\` part en arrière-plan avant la première recherche`;
  return [
    `Graphe GitNexus du dépôt ${etat}. Toute recherche de code passe d'abord par le MCP gitnexus, repo="${racine}" : query pour trouver par le sens ce qui existe déjà, context pour situer un symbole, impact avant de le modifier, detect_changes sur un diff. Grep et Read viennent ensuite, pour le détail.`,
  ];
};

export const contexteDeReprise = (racine, nom, humain) => {
  const tete = [`${humain} est l'humain qui décide du produit et valide push, PR et merge.`, ...grapheDu(racine)].join("\n");
  const lignes = tasklistsOuvertes(racine, nom);
  return lignes.length === 0
    ? tete
    : `${tete}\nTask lists livrer ouvertes pour le dépôt ${nom}. Une task list livrée est supprimée par la garde de fin de tour ; celles-ci ne le sont pas encore, et une réponse sur l'une d'elles la nomme par son chemin :\n${lignes.join("\n")}`;
};

function reprendre() {
  try {
    const entree = JSON.parse(readFileSync(0, "utf8") || "{}");
    initialiserLesReglages();
    const reglages = reglagesDe();
    const { racine, nom } = depotDe(entree.cwd ?? process.env.CLAUDE_PROJECT_DIR ?? process.cwd(), reglages.profils);
    const tenues = entree.source === "compact" ? tasklistsDeLaSession(transcriptionDe(entree), racine) : [];
    const steps = tenues.map((chemin) => `${chemin}\n${lotsDu(chemin).map(prochaineDu).join("\n")}`);
    const additionalContext = [
      contexteDeReprise(racine, nom, reglages.humain),
      ...(steps.length === 0 ? [] : [`Step en cours des task lists que cette session tenait avant la compaction, telle que \`ETAT <task list> --prochaine\` la rend :\n${steps.join("\n")}`]),
    ].join("\n");
    process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: "SessionStart", additionalContext } }));
  } catch (panne) {
    process.stderr.write(`[reprise] panne, session ouverte sans reprise : ${panne}\n`);
  }
}

if (lanceDirectement(import.meta.url)) {
  reprendre();
}
