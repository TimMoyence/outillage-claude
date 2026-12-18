#!/usr/bin/env node
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { closeSync, mkdirSync, openSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { depotDe } from "./depots.mjs";
import { lanceDirectement } from "./lancement.mjs";

const PASSES_AU_PLUS = 3;
const ANALYSE = ["analyze", "--index-only", "--drop-embeddings"];
const FICHIERS_SANS_CHEMIN = "MATCH (f:File) WHERE f.filePath = '' RETURN count(f) AS vides";
const IDENTIFIANT = /^[A-Za-z_$][\w$]{2,}$/;
const FORME_DE_CODE = /[a-z][A-Z]|[A-Za-z]_[A-Za-z]/;
const OPTIONS_A_VALEUR = new Set(["-A", "-B", "-C", "-m", "-f", "--max-depth", "--max-count", "--threads", "--open-files-in-pager"]);

const dossierDe = (racine) => join(tmpdir(), "counterproof-graphe", createHash("sha1").update(racine).digest("hex").slice(0, 12));
export const verrouDe = (racine) => `${dossierDe(racine)}.pid`;
const journalDe = (racine) => `${dossierDe(racine)}.log`;

const headDe = (racine) => spawnSync("git", ["-C", racine, "rev-parse", "HEAD"], { encoding: "utf8" }).stdout.trim();

const commitIndexe = (racine) => {
  try {
    return JSON.parse(readFileSync(join(racine, ".gitnexus", "meta.json"), "utf8")).lastCommit;
  } catch {
    return undefined;
  }
};

export const indexEnRetard = (racine) => {
  const indexe = commitIndexe(racine);
  return indexe !== undefined && indexe !== headDe(racine);
};

const vivant = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (panne) {
    return panne.code === "EPERM";
  }
};

const prendreLeVerrou = (verrou) => {
  for (let essai = 0; essai < 2; essai++) {
    try {
      closeSync(openSync(verrou, "wx"));
      return true;
    } catch (panne) {
      if (panne.code !== "EEXIST") throw panne;
      const pid = Number(readFileSync(verrou, "utf8"));
      if (pid > 0 && vivant(pid)) return false;
      unlinkSync(verrou);
    }
  }
  return false;
};

export const rafraichirLIndex = (racine, env = process.env) => {
  const verrou = verrouDe(racine);
  const journal = journalDe(racine);
  mkdirSync(join(verrou, ".."), { recursive: true });
  if (!prendreLeVerrou(verrou)) return { etat: "en-cours", journal };
  const passeur = spawn(process.execPath, [fileURLToPath(import.meta.url), racine], { cwd: racine, detached: true, stdio: "ignore", env });
  writeFileSync(verrou, String(passeur.pid));
  passeur.unref();
  return { etat: "lance", journal };
};

const fichiersSansChemin = (racine) => {
  const { status, stdout } = spawnSync("gitnexus", ["cypher", "-r", racine, FICHIERS_SANS_CHEMIN], { cwd: racine, encoding: "utf8" });
  const compte = status === 0 ? /\|\s*(\d+)\s*\|/.exec(stdout)?.[1] : undefined;
  return compte === undefined ? undefined : Number(compte);
};

const analyser = (racine, journal, ...options) => {
  const { status, error } = spawnSync("gitnexus", [...ANALYSE, ...options], { cwd: racine, stdio: ["ignore", journal, journal] });
  if (status !== 0) return String(status ?? error?.code);
  const vides = fichiersSansChemin(racine);
  if (vides === undefined) return "unverified, cypher did not read the graph";
  if (vides === 0) return "0";
  if (options.includes("--force")) return `corrupt, ${vides} files without a path in the graph`;
  writeFileSync(journal, `[counterproof] ${vides} files without a path in the graph: rebuilt with --force\n`);
  return analyser(racine, journal, "--force");
};

const passer = (racine) => {
  const journal = openSync(journalDe(racine), "w");
  try {
    for (let passe = 1; passe <= PASSES_AU_PLUS; passe++) {
      const avant = headDe(racine);
      writeFileSync(journal, `[counterproof] pass ${passe} at ${avant.slice(0, 7)}, ${new Date().toISOString()}\n`);
      const verdict = analyser(racine, journal);
      writeFileSync(journal, `[counterproof] EXIT=${verdict}\n`);
      if (verdict !== "0" || headDe(racine) === avant) break;
    }
  } finally {
    closeSync(journal);
    const verrou = verrouDe(racine);
    try {
      if (readFileSync(verrou, "utf8") === String(process.pid)) unlinkSync(verrou);
    } catch {}
  }
};

const segments = (commande) =>
  [...commande.matchAll(/"([^"]*)"|'([^']*)'|(\|\||&&|[|;\n])|([^\s"'|;&]+)/g)].reduce(
    (liste, [, doubles, simples, operateur, nu]) => {
      if (operateur) liste.push([]);
      else liste.at(-1).push({ mot: doubles ?? simples ?? nu, cite: nu === undefined });
      return liste;
    },
    [[]],
  );

export const identifiantsCherchesParMot = (commande) =>
  segments(commande).flatMap((jetons) => {
    const debut = jetons.findIndex(({ mot }, i) => mot === "git" && jetons[i + 1]?.mot === "grep");
    if (debut < 0) return [];
    let parMot = false;
    let motif;
    const reste = jetons.slice(debut + 2);
    for (let i = 0; i < reste.length; i++) {
      const { mot, cite } = reste[i];
      if (!cite && mot === "--") break;
      if (!cite && (mot === "-e" || mot === "--regexp")) {
        motif ??= reste[++i]?.mot;
      } else if (!cite && mot === "--word-regexp") {
        parMot = true;
      } else if (!cite && /^-[^-]/.test(mot)) {
        if (mot.includes("w")) parMot = true;
        if (OPTIONS_A_VALEUR.has(mot)) i++;
      } else if (!cite && mot.startsWith("--")) {
        if (OPTIONS_A_VALEUR.has(mot)) i++;
      } else {
        motif ??= mot;
      }
    }
    const noms = (motif ?? "").split(/\\?\|/);
    return parMot && noms.every((nom) => IDENTIFIANT.test(nom) && FORME_DE_CODE.test(nom)) ? noms : [];
  });

const rappeler = (racine, commande) => {
  const noms = identifiantsCherchesParMot(commande);
  if (noms.length === 0 || commitIndexe(racine) === undefined) return undefined;
  return `GitNexus has this repository indexed: \`context\` on ${noms.join(", ")} gives callers, callees and processes in one call (MCP \`context({name})\`, or \`gitnexus context <name> -f <file>\`); git grep stays for literals and the graph's blind spots.`;
};

export const annonceDuRafraichissement = ({ etat, journal }) =>
  `${etat === "lance" ? "refresh launched in the background" : "refresh already running"} (journal ${journal}); until it ends, a graph verdict on recent symbols is confirmed by grep.`;

const suivre = (racine) => {
  if (!indexEnRetard(racine)) return undefined;
  const rafraichissement = rafraichirLIndex(racine);
  return rafraichissement.etat === "lance" ? `GitNexus: HEAD moved past the index; ${annonceDuRafraichissement(rafraichissement)}` : undefined;
};

function crochet() {
  try {
    const entree = JSON.parse(readFileSync(0, "utf8") || "{}");
    const { racine, nom } = depotDe(entree.cwd ?? process.cwd());
    if (nom === null) return;
    const evenement = entree.hook_event_name;
    const additionalContext = evenement === "PreToolUse" ? rappeler(racine, entree.tool_input?.command ?? "") : suivre(racine);
    if (additionalContext) process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: evenement, additionalContext } }));
  } catch (panne) {
    process.stderr.write(`[graphe] failure, nothing done: ${panne}\n`);
  }
}

if (lanceDirectement(import.meta.url)) {
  if (process.argv[2]) passer(process.argv[2]);
  else crochet();
}
