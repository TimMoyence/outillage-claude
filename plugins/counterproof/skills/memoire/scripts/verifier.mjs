#!/usr/bin/env node
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { homedir } from "node:os";

import { lanceDirectement } from "../../../hooks/lancement.mjs";

const CLAUDE = () => join(homedir(), ".claude");
export const carnetGlobal = () => join(CLAUDE(), "memory");
const TYPES = new Set(["user", "feedback", "project", "reference"]);
const LIGNES_PAR_FICHE = 10;
const LIGNES_DU_ROUTEUR = 60;
const FICHIER_CITE = /`([A-Za-z0-9_.@-][^`\s*{}<>$|"']*\.[a-z]{1,5})(:\d[\d,-]*)?`/g;
const SKILL_CITEE = /`([a-z][a-z0-9-]*):([a-z][a-z0-9-]*)`/g;

const encoderCommeClaudeCode = (nom) => nom.replace(/[^A-Za-z0-9]/g, "-");

function entreesDe(dossier) {
  try {
    return readdirSync(dossier);
  } catch {
    return [];
  }
}

function depotDuProjet(nom) {
  const explorer = (racine, reste) => {
    if (reste === "") return racine;
    for (const entree of entreesDe(racine)) {
      const code = encoderCommeClaudeCode(entree);
      if (reste !== code && !reste.startsWith(`${code}-`)) continue;
      const candidat = join(racine, entree);
      if (!existsSync(candidat) || !statSync(candidat).isDirectory()) continue;
      const trouve = explorer(candidat, reste.slice(code.length + 1));
      if (trouve) return trouve;
    }
    return null;
  };
  return explorer("/", nom.slice(1));
}

function skillsInstallees() {
  const plugins = new Set();
  const parSkill = new Map();
  let installes = {};
  try {
    installes = JSON.parse(readFileSync(join(CLAUDE(), "plugins", "installed_plugins.json"), "utf8")).plugins ?? {};
  } catch {
    return { plugins, parSkill };
  }
  for (const [cle, installations] of Object.entries(installes)) {
    const plugin = cle.split("@")[0];
    plugins.add(plugin);
    for (const { installPath } of installations ?? []) {
      for (const skill of entreesDe(join(installPath ?? "", "skills"))) parSkill.set(skill, plugin);
      for (const agent of entreesDe(join(installPath ?? "", "agents"))) parSkill.set(basename(agent, ".md"), plugin);
    }
  }
  return { plugins, parSkill };
}

function cheminExiste(chemin, depot, carnet) {
  const bases = depot ? [carnet, depot, ...voisins(depot)] : [carnet];
  return bases.some((b) => existsSync(join(b, chemin)));
}

const voisinsEnCache = new Map();
function voisins(depot) {
  if (!voisinsEnCache.has(depot)) {
    const parent = dirname(depot);
    voisinsEnCache.set(depot, readdirSync(parent).map((f) => join(parent, f)).filter((p) => p !== depot && statSync(p).isDirectory()));
  }
  return voisinsEnCache.get(depot);
}

function entete(texte) {
  const lignes = texte.split("\n");
  if (lignes[0] !== "---") return null;
  const fin = lignes.indexOf("---", 1);
  if (fin === -1) return null;
  const tete = lignes.slice(1, fin);
  const valeur = (k) => {
    const l = tete.find((x) => x.trim().startsWith(`${k}:`));
    return l ? l.trim().slice(k.length + 1).trim().replace(/^"(.*)"$/, "$1") : "";
  };
  return { valeur, corps: lignes.slice(fin + 1) };
}

function fichesDe(carnet) {
  const fiches = [];
  for (const dossier of [carnet, join(carnet, "fiches")]) {
    for (const f of entreesDe(dossier)) {
      const p = join(dossier, f);
      if (statSync(p).isFile() && f.endsWith(".md") && f !== "MEMORY.md") fiches.push(p);
    }
  }
  return fiches;
}

function skillsPerimees(texte, court, skills) {
  const griefs = [];
  for (const [, plugin, skill] of texte.matchAll(SKILL_CITEE)) {
    const actuel = skills.parSkill.get(skill);
    if (actuel && actuel !== plugin && !skills.plugins.has(plugin)) griefs.push(`STALE SKILL in ${court}: \`${plugin}:${skill}\` (now \`${actuel}:${skill}\`)`);
  }
  return griefs;
}

export function verifierUnCarnet(carnet, depot, { nomsGlobaux = new Set(), skills = skillsInstallees() } = {}) {
  const griefs = [];
  const routeur = join(carnet, "MEMORY.md");
  const fiches = fichesDe(carnet);
  if (!existsSync(routeur)) return fiches.length === 0 ? [] : [`NO MEMORY.md although ${fiches.length} notes exist`];
  const texteDuRouteur = readFileSync(routeur, "utf8");
  const lignesDuRouteur = texteDuRouteur.trimEnd().split("\n").length;
  if (lignesDuRouteur > LIGNES_DU_ROUTEUR) griefs.push(`ROUTER TOO LONG: ${lignesDuRouteur} lines > ${LIGNES_DU_ROUTEUR}`);
  griefs.push(...skillsPerimees(texteDuRouteur, "MEMORY.md", skills));
  const citees = new Set([...texteDuRouteur.matchAll(/\]\(([^)\s]+\.md)\)/g)].map((m) => join(carnet, m[1])));
  for (const c of citees) if (!existsSync(c)) griefs.push(`DEAD LINK in MEMORY.md: ${c.slice(carnet.length + 1)}`);
  const noms = new Set([...fiches.map((f) => basename(f, ".md")), ...nomsGlobaux]);

  for (const f of fiches) {
    const court = f.slice(carnet.length + 1);
    if (!citees.has(f)) griefs.push(`NOT ROUTED: ${court}`);
    const texte = readFileSync(f, "utf8");
    const e = entete(texte);
    if (!e) {
      griefs.push(`NO FRONTMATTER: ${court}`);
      continue;
    }
    if (e.valeur("name") !== basename(f, ".md")) griefs.push(`NAME ≠ FILE: ${court}`);
    if (e.valeur("description") === "") griefs.push(`EMPTY DESCRIPTION: ${court}`);
    if (!TYPES.has(e.valeur("type"))) griefs.push(`INVALID TYPE "${e.valeur("type")}": ${court}`);
    const corps = e.corps.filter((l) => l.trim() !== "").length;
    if (corps > LIGNES_PAR_FICHE) griefs.push(`NOTE TOO LONG: ${court} (${corps} lines > ${LIGNES_PAR_FICHE})`);
    for (const m of texte.matchAll(/\[\[([^\]]+)\]\]/g)) if (!noms.has(m[1])) griefs.push(`DEAD LINK [[${m[1]}]] in ${court}`);
    griefs.push(...skillsPerimees(texte, court, skills));
    for (const m of texte.matchAll(FICHIER_CITE)) {
      if (m[1].includes("://") || m[1].startsWith("./") || m[1].startsWith("../../")) continue;
      if (m[2]) griefs.push(`LINE NUMBER in ${court}: ${m[1]}${m[2]} (it drifts: cite the file or the symbol)`);
      if (m[1].includes("/") && !cheminExiste(m[1], depot, carnet)) griefs.push(`MISSING PATH in ${court}: ${m[1]}`);
    }
  }
  return griefs;
}

export function griefsDeLaSession(carnetDuProjet, depot) {
  const skills = skillsInstallees();
  const nomsGlobaux = new Set(fichesDe(carnetGlobal()).map((f) => basename(f, ".md")));
  return [carnetGlobal(), carnetDuProjet].flatMap((carnet, i) => verifierUnCarnet(carnet, i === 0 ? null : depot, { nomsGlobaux, skills }));
}

export function griefsDesCarnets(cible) {
  const skills = skillsInstallees();
  const nomsGlobaux = new Set(fichesDe(carnetGlobal()).map((f) => basename(f, ".md")));
  const projets = join(CLAUDE(), "projects");
  const carnets = [
    ...(cible && !"global".includes(cible) ? [] : [{ nom: "global", carnet: carnetGlobal(), depot: null }]),
    ...entreesDe(projets)
      .filter((p) => existsSync(join(projets, p, "memory")) && (!cible || p.includes(cible)))
      .map((p) => ({ nom: p, carnet: join(projets, p, "memory"), depot: depotDuProjet(p) })),
  ];
  return carnets.map(({ nom, carnet, depot }) => ({ nom, griefs: verifierUnCarnet(carnet, depot, { nomsGlobaux, skills }) }));
}

if (lanceDirectement(import.meta.url)) {
  const resultats = griefsDesCarnets(process.argv[2]);
  const total = resultats.reduce((somme, { nom, griefs }) => {
    if (griefs.length > 0) console.log(`${nom}\n  ${griefs.join("\n  ")}`);
    return somme + griefs.length;
  }, 0);
  console.log(total === 0 ? `NO ISSUE in ${resultats.length} notebooks` : `${total} issues`);
  process.exit(total === 0 ? 0 : 1);
}
