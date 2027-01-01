#!/usr/bin/env node
import { createReadStream, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { createInterface } from "node:readline";

import { ouVide } from "../../../hooks/lancement.mjs";

const entreesDe = ouVide(readdirSync);
const transcriptsDe = (dossier) => entreesDe(dossier).filter((nom) => nom.endsWith(".jsonl")).map((nom) => join(dossier, nom));
const encode = (chemin) => chemin.replace(/[^A-Za-z0-9]/g, "-");

const PARLANTE = /"tool_use"|"mcp_instructions_delta"|"deferred_tools_delta"|"skill_listing"|<command-name>/;
const COMMANDE_TAPEE = /^\s*(?:<command-message>[^<]*<\/command-message>\s*)?<command-name>\/?([^<]+)</;

const serveurDe = (nom) => nom.replace(/[^A-Za-z0-9_-]/g, "_");
const prefixeDe = (serveur) => `mcp__${serveur}__`;
const groupeDe = (skill) => skill.replace(/^\//, "").split(":")[0];

const textesDe = (contenu) => (typeof contenu === "string" ? [contenu] : Array.isArray(contenu) ? contenu.map((bloc) => bloc?.text ?? "") : []);

const noterLAnnonce = ({ type, names = [], addedNames = [] }, annonces) => {
  if (type === "skill_listing") names.forEach((nom) => annonces.skills.add(groupeDe(nom)));
  if (type === "mcp_instructions_delta") addedNames.forEach((nom) => annonces.serveurs.add(serveurDe(nom)));
  if (type === "deferred_tools_delta") addedNames.filter((nom) => nom.startsWith("mcp__")).forEach((nom) => annonces.outils.add(nom));
};

const noterLAppel = ({ name = "", input }, appeles) => {
  if (name.startsWith("mcp__")) appeles.outils.add(name);
  if (/McpResource/.test(name) && input?.server) appeles.outils.add(prefixeDe(serveurDe(input.server)));
  if (name === "Skill" && input?.skill) appeles.skills.add(groupeDe(input.skill));
};

const GENRES = ["serveurs", "outils", "skills"];
const registre = () => Object.fromEntries(GENRES.map((genre) => [genre, new Set()]));

const lireLeTranscript = async (chemin, racine) => {
  const vu = { annonces: registre(), appeles: registre() };
  let cwd;
  for await (const ligne of createInterface({ input: createReadStream(chemin), crlfDelay: Infinity })) {
    if (cwd !== undefined && !PARLANTE.test(ligne)) continue;
    let entree;
    try {
      entree = JSON.parse(ligne);
    } catch {
      continue;
    }
    cwd ??= entree?.cwd;
    if (racine !== undefined && cwd !== undefined && cwd !== racine && !cwd.startsWith(`${racine}/`)) return null;
    if (entree?.type === "attachment") noterLAnnonce(entree.attachment ?? {}, vu.annonces);
    const contenu = entree?.message?.content;
    if (entree?.type === "assistant" && Array.isArray(contenu)) contenu.filter((bloc) => bloc?.type === "tool_use").forEach((bloc) => noterLAppel(bloc, vu.appeles));
    if (entree?.type === "user") textesDe(contenu).map((texte) => COMMANDE_TAPEE.exec(texte)?.[1]).filter(Boolean).forEach((nom) => vu.appeles.skills.add(groupeDe(nom)));
  }
  return cwd === undefined ? null : vu;
};

const fondre = (vus) =>
  vus.reduce(
    (total, { annonces, appeles }) => {
      for (const genre of GENRES) {
        annonces[genre].forEach((nom) => total.annonces[genre].add(nom));
        appeles[genre].forEach((nom) => total.appeles[genre].add(nom));
      }
      return total;
    },
    { annonces: registre(), appeles: registre() },
  );

const racine = resolve(process.argv[2] ?? ".");
const projets = join(homedir(), ".claude", "projects");
const sessions = [];
for (const dossier of entreesDe(projets).filter((nom) => nom === encode(racine) || nom.startsWith(`${encode(racine)}-`))) {
  for (const chemin of transcriptsDe(join(projets, dossier))) {
    const session = await lireLeTranscript(chemin, racine);
    if (session === null) continue;
    const agents = [];
    for (const agent of transcriptsDe(join(chemin.slice(0, -".jsonl".length), "subagents"))) agents.push(await lireLeTranscript(agent));
    const vu = fondre([session, ...agents.filter((agent) => agent !== null)]);
    if (GENRES.some((genre) => vu.annonces[genre].size > 0)) sessions.push(vu);
  }
}
const { annonces, appeles } = fondre(sessions);
const aUnOutil = (outils, serveur) => [...outils].some((outil) => outil.startsWith(prefixeDe(serveur)));
const deduits = [...annonces.outils].filter((outil) => ![...annonces.serveurs].some((serveur) => aUnOutil([outil], serveur))).map((outil) => outil.split("__")[1]);
const serveursSansAppel = [...new Set([...annonces.serveurs, ...deduits])].filter((serveur) => !aUnOutil(appeles.outils, serveur)).sort();
const skillsSansAppel = [...annonces.skills].filter((skill) => !appeles.skills.has(skill)).sort();
const duree = `${sessions.length} session${sessions.length > 1 ? "s" : ""}`;
const lignes = [...serveursSansAppel, ...skillsSansAppel.map((nom) => `skills ${nom}`)].map((nom) => `${nom} · 0 call in ${duree}`);
console.log(sessions.length === 0 ? "no session of this repository to measure" : lignes.length === 0 ? `nothing unused in ${duree}` : lignes.join("\n"));
