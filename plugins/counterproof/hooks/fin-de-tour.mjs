#!/usr/bin/env node
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";

import { fichiersDuTour, transcriptionDe } from "./fichiers-du-tour.mjs";

const JUGEABLES = /\.(ts|tsx|mts|cts|js|jsx|mjs|cjs)$/;
const TYPES = /\.(ts|tsx|mts|cts)$/;
const CONFIGS_ESLINT = ["js", "mjs", "cjs", "ts", "mts", "cts"].map((ext) => `eslint.config.${ext}`);
const CONFIGS_BIOME = ["biome.json", "biome.jsonc"];
const DIAGNOSTIC_TS = /^(?:(\S+):typecheck: )?(\S+?)(?:\(\d+,\d+\)|:\d+:\d+) ?[:-] error TS\d+/;
const PREFIXE_TURBO = /^\S+:typecheck: /;
const LIGNES_MAX = 200;

const racineGit = (dossier) => {
  const { status, stdout } = spawnSync("git", ["-C", dossier, "rev-parse", "--show-toplevel"], { encoding: "utf8" });
  return status === 0 ? stdout.trim() : null;
};

const remonter = (depuis, racine, trouve) => {
  for (let dossier = depuis; ; dossier = dirname(dossier)) {
    if (trouve(dossier)) return dossier;
    if (dossier === racine || dossier === dirname(dossier)) return null;
  }
};

const porteUn = (noms) => (dossier) => noms.some((nom) => existsSync(join(dossier, nom)));

const binaire = (depuis, racine, nom) => {
  const dossier = remonter(depuis, racine, porteUn([`node_modules/.bin/${nom}`]));
  return dossier === null ? null : join(dossier, "node_modules/.bin", nom);
};

const grouper = (fichiers, cle) => {
  const groupes = new Map();
  for (const fichier of fichiers) {
    const valeur = cle(fichier);
    if (valeur !== null) groupes.set(valeur, [...(groupes.get(valeur) ?? []), fichier]);
  }
  return [...groupes];
};

const lancer = (commande, args, cwd) =>
  new Promise((fin) => {
    const enfant = spawn(commande, args, { cwd, env: { ...process.env, FORCE_COLOR: "0", NO_COLOR: "1" } });
    let sortie = "";
    enfant.stdout.on("data", (morceau) => (sortie += morceau));
    enfant.stderr.on("data", (morceau) => (sortie += morceau));
    enfant.on("error", (panne) => fin({ status: 127, sortie: String(panne) }));
    enfant.on("close", (status) => fin({ status: status ?? 1, sortie: sortie.replace(/\u001b\[[\d;]*m/g, "").trim() }));
  });

const section = (titre, corps) => `== ${titre} ==\n${corps}`;

const parConfig = (racine, fichiers, configs, outil, args) =>
  grouper(fichiers, (fichier) => remonter(dirname(fichier), racine, porteUn(configs))).map(async ([dossier, lot]) => {
    const bin = binaire(dossier, racine, outil);
    if (bin === null) return "";
    const { status, sortie } = await lancer(bin, args(bin, lot), dossier);
    return status === 0 ? "" : section(`${outil} ${relative(racine, dossier) || "."}`, sortie);
  });

const eslint = (racine, fichiers) =>
  parConfig(racine, fichiers, CONFIGS_ESLINT, "eslint", (bin, lot) => [
    "--cache",
    "--cache-location",
    join(dirname(dirname(bin)), ".cache/counterproof-eslint/"),
    "--max-warnings=0",
    "--no-warn-ignored",
    "--format",
    "stylish",
    ...lot,
  ]);

const biome = (racine, fichiers) =>
  parConfig(racine, fichiers, CONFIGS_BIOME, "biome", (_bin, lot) => [
    "lint",
    "--diagnostic-level=error",
    "--colors=off",
    "--reporter=concise",
    "--no-errors-on-unmatched",
    ...lot,
  ]);

const lirePaquet = (dossier) => {
  try {
    return JSON.parse(readFileSync(join(dossier, "package.json"), "utf8"));
  } catch {
    return {};
  }
};

const gestionnaire = (racine) =>
  [["pnpm-lock.yaml", "pnpm"], ["yarn.lock", "yarn"], ["bun.lock", "bun"], ["bun.lockb", "bun"]].find(([verrou]) => existsSync(join(racine, verrou)))?.[1] ?? "npm";

export const erreursNommant = (sortie, dossierDe, voulus) => {
  const gardees = [];
  let localisees = 0;
  let garde = false;
  for (const ligne of sortie.split("\n")) {
    const diagnostic = ligne.match(DIAGNOSTIC_TS);
    if (diagnostic) {
      localisees++;
      const dossier = dossierDe(diagnostic[1]);
      garde = dossier !== undefined && voulus.has(resolve(dossier, diagnostic[2]));
    } else if (!/^\s/.test(ligne.replace(PREFIXE_TURBO, ""))) garde = false;
    if (garde) gardees.push(ligne);
  }
  return { gardees: gardees.join("\n"), localisees };
};

const verdictDuTypecheck = ({ status, sortie }, dossierDe, voulus) => {
  if (status === 0) return "";
  const { gardees, localisees } = erreursNommant(sortie, dossierDe, voulus);
  if (gardees !== "") return section("tsc", gardees);
  return localisees > 0 ? "" : section("typecheck failed without a located diagnostic", sortie.split("\n").slice(-20).join("\n"));
};

const typecheck = async (racine, fichiers) => {
  const voulus = new Set(fichiers);
  const paquets = grouper(fichiers.filter((fichier) => TYPES.test(fichier)), (fichier) => remonter(dirname(fichier), racine, porteUn(["package.json"])))
    .map(([dossier]) => ({ dossier, ...lirePaquet(dossier) }))
    .filter((paquet) => paquet.scripts?.typecheck);
  if (paquets.length === 0) return [];
  const turbo = existsSync(join(racine, "turbo.json")) ? binaire(racine, racine, "turbo") : null;
  if (turbo !== null && paquets.every((paquet) => paquet.name)) {
    const dossiers = new Map(paquets.map((paquet) => [paquet.name, paquet.dossier]));
    const args = ["run", "typecheck", ...paquets.map((paquet) => `--filter=${paquet.name}`), "--continue=dependencies-successful", "--output-logs=errors-only"];
    return [verdictDuTypecheck(await lancer(turbo, args, racine), (nom) => dossiers.get(nom), voulus)];
  }
  const pm = gestionnaire(racine);
  return Promise.all(
    paquets.map(async (paquet) => verdictDuTypecheck(await lancer(pm, ["run", "typecheck"], paquet.dossier), () => paquet.dossier, voulus)),
  );
};

const jugerLeDepot = ([racine, fichiers]) => [...eslint(racine, fichiers), ...biome(racine, fichiers), typecheck(racine, fichiers)];

const empreinteDe = (entree) =>
  join(tmpdir(), `counterproof-fin-de-tour-${`${entree.session_id ?? "sans-session"}-${entree.agent_id ?? "principal"}`.replace(/[^\w-]/g, "_")}`);

const entree = JSON.parse(readFileSync(0, "utf8") || "{}");
const fichiers = fichiersDuTour(transcriptionDe(entree)).filter((chemin) => JUGEABLES.test(chemin) && existsSync(chemin));
const sections = (await Promise.all(grouper(fichiers, (chemin) => racineGit(dirname(chemin))).flatMap(jugerLeDepot))).flat().filter(Boolean);
const rapport = sections.join("\n\n");
const memoire = empreinteDe(entree);

if (rapport === "") {
  rmSync(memoire, { force: true });
} else {
  const empreinte = createHash("sha256").update(rapport).digest("hex");
  if (entree.stop_hook_active === true && existsSync(memoire) && readFileSync(memoire, "utf8") === empreinte) {
    process.stderr.write("[fin-de-tour] same red after a retry: handed back without blocking, the commit gate decides.\n");
  } else {
    writeFileSync(memoire, empreinte);
    const lignes = rapport.split("\n");
    process.stderr.write(
      `[fin-de-tour] Lint or typecheck is red on files this turn wrote. Fix the cause before handing back: no blind \`--fix\`, no disable.\n\n${lignes.slice(0, LIGNES_MAX).join("\n")}${lignes.length > LIGNES_MAX ? `\n… ${lignes.length - LIGNES_MAX} more lines` : ""}\n`,
    );
    process.exitCode = 2;
  }
}
