#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { lotDe, phaseDe, prochaineDe } from "../skills/livrer/scripts/etat-du-lot.mjs";
import { derniereRevue } from "../skills/memoire/scripts/retours.mjs";
import { carnetGlobal, griefsDeLaSession } from "../skills/memoire/scripts/verifier.mjs";
import { depotDe } from "./depots.mjs";
import { tasklistsDeLaSession, transcriptionDe } from "./fichiers-du-tour.mjs";
import { annonceDuRafraichissement, rafraichirLIndex } from "./graphe.mjs";
import { lanceDirectement, ouVide } from "./lancement.mjs";
import { initialiserLesReglages, reglagesDe } from "./reglages.mjs";

const lotDu = ouVide((chemin) => [{ ...lotDe(chemin), phase: phaseDe(chemin) }]);
const prochaineDu = ouVide((chemin) => [prochaineDe(chemin)]);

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
    .flatMap(({ chemin, garde }) => lotDu(chemin).filter(garde).map((lot) => `- ${chemin} · lot ${lot.lot} (${lot.mode}) · ${lot.phase}`));
};

const grapheDu = (racine, rafraichir) => {
  let statut;
  try {
    statut = JSON.parse(spawnSync("gitnexus", ["status", "--json"], { cwd: racine, encoding: "utf8", timeout: 5000 }).stdout);
  } catch {
    return [];
  }
  if (!statut?.status) return [];
  const derive =
    statut.contentDrift?.status === "drifted"
      ? `, ${Object.values(statut.contentDrift.counts ?? {}).reduce((somme, n) => somme + n, 0)} files modified since the index`
      : "";
  const etat =
    statut.status === "up-to-date"
      ? "up to date"
      : `behind (indexed at ${statut.index?.commit?.slice(0, 7)}, HEAD ${statut.current?.commit?.slice(0, 7)}${derive}): ${annonceDuRafraichissement(rafraichir(racine))}`;
  return [
    `GitNexus graph of the repository ${etat.replace(/\.$/, "")}. Every code search goes through the gitnexus MCP first, repo="${racine}": query to find by meaning what already exists, context to locate a symbol, impact before modifying it, detect_changes on a diff. Its tools are deferred: load them before the first search, in one call, ToolSearch \`select:mcp__plugin_counterproof_gitnexus__query,mcp__plugin_counterproof_gitnexus__context,mcp__plugin_counterproof_gitnexus__impact,mcp__plugin_counterproof_gitnexus__detect_changes\`. Grep and Read come next, for the detail.`,
  ];
};

const REGLES = fileURLToPath(new URL("../rules.md", import.meta.url));

const reglesPour = (humain, desactivees) =>
  readFileSync(REGLES, "utf8")
    .replaceAll("{human}", humain)
    .split("\n")
    .filter((ligne) => !desactivees.includes(Number(/^(\d+)\. /.exec(ligne)?.[1])))
    .join("\n")
    .trim();

const VERIFIER = fileURLToPath(new URL("../skills/memoire/scripts/verifier.mjs", import.meta.url));
const RETOURS = fileURLToPath(new URL("../skills/memoire/scripts/retours.mjs", import.meta.url));
const JOURS_ENTRE_DEUX_REVUES = 7;

const carnetDeLaSession = (entree) =>
  join(
    entree.transcript_path ? dirname(entree.transcript_path) : join(homedir(), ".claude", "projects", (entree.cwd ?? process.cwd()).replace(/[^A-Za-z0-9]/g, "-")),
    "memory",
  );

const memoireEnDefaut = (entree, racine) => {
  const griefs = griefsDeLaSession(carnetDeLaSession(entree), racine);
  return griefs.length === 0
    ? []
    : [
        `Memory: ${griefs.length} issue${griefs.length > 1 ? "s" : ""} in the notebooks of this session (\`node ${VERIFIER}\` lists them). They are reds like any other: fix them with the counterproof:memoire skill.`,
      ];
};

const revueDue = (maintenant = new Date()) => {
  if (!existsSync(join(carnetGlobal(), "MEMORY.md"))) return undefined;
  const derniere = derniereRevue();
  if (derniere && maintenant - derniere < JOURS_ENTRE_DEUX_REVUES * 86_400_000) return undefined;
  return `Transcript review due (last: ${derniere ? derniere.toISOString().slice(0, 10) : "never"}): \`node ${RETOURS}\` lists the corrections since then, and the counterproof:memoire skill triages them. Claude Code deletes transcripts after cleanupPeriodDays.`;
};

export const contexteDeReprise = (racine, nom, humain, rafraichir = rafraichirLIndex) => {
  const tete = [`${humain} is the human who decides the product and orders the push to a protected branch and the merge.`, ...grapheDu(racine, rafraichir)].join("\n");
  const lignes = tasklistsOuvertes(racine, nom);
  return lignes.length === 0
    ? tete
    : `${tete}\nOpen livrer task lists for the repository ${nom}. A delivered task list is deleted by the end-of-turn guard; these are not yet, and an answer about one of them names it by its path:\n${lignes.join("\n")}`;
};

function reprendre() {
  try {
    const entree = JSON.parse(readFileSync(0, "utf8") || "{}");
    initialiserLesReglages();
    const reglages = reglagesDe();
    const { racine, nom } = depotDe(entree.cwd ?? process.env.CLAUDE_PROJECT_DIR ?? process.cwd(), reglages.profils);
    const tenues = entree.source === "compact" ? tasklistsDeLaSession(transcriptionDe(entree), racine) : [];
    const steps = tenues.map((chemin) => `${chemin}\n${prochaineDu(chemin).join("\n")}`);
    const additionalContext = [
      reglesPour(reglages.humain, reglages.reglesDesactivees),
      ...memoireEnDefaut(entree, racine),
      contexteDeReprise(racine, nom, reglages.humain),
      ...(steps.length === 0 ? [] : [`Current case of the task lists this session held before the compaction, as \`ETAT <task list> --prochaine\` returns it:\n${steps.join("\n")}`]),
      ...(nom === null || existsSync(join(racine, ".claude", "counterproof.json"))
        ? []
        : ["This repository has no counterproof profile yet (`.claude/counterproof.json`): `/counterproof:init` detects its commands and writes it."]),
    ].join("\n");
    process.stdout.write(JSON.stringify({ systemMessage: revueDue(), hookSpecificOutput: { hookEventName: "SessionStart", additionalContext } }));
  } catch (panne) {
    process.stderr.write(`[reprise] failure, session opened without resumption: ${panne}\n`);
  }
}

if (lanceDirectement(import.meta.url)) {
  reprendre();
}
