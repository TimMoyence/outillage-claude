#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";

import { depotDe, profilVersionne } from "../../../hooks/depots.mjs";
import { lanceDirectement } from "../../../hooks/lancement.mjs";
import { reglagesDe } from "../../../hooks/reglages.mjs";

const lire = (racine, chemin) => {
  try {
    return readFileSync(join(racine, chemin), "utf8");
  } catch {
    return "";
  }
};

const json = (texte) => {
  try {
    return JSON.parse(texte);
  } catch {
    return {};
  }
};

const fichiersDe = (racine, ...motifs) =>
  (spawnSync("git", ["-C", racine, "ls-files", "--cached", "--others", "--exclude-standard", "--", ...motifs], { encoding: "utf8" }).stdout ?? "").split("\n").filter(Boolean);

export const manifestes = (racine) =>
  fichiersDe(racine, "*package.json")
    .filter((chemin) => basename(chemin) === "package.json")
    .map((chemin) => ({ chemin, ...json(lire(racine, chemin)) }));

const javascriptDu = (racine) => {
  const paquets = manifestes(racine);
  const scriptsDeLaRacine = paquets.find((paquet) => paquet.chemin === "package.json")?.scripts ?? {};
  return {
    present: paquets.length > 0,
    monorepo: paquets.length > 1,
    dependances: new Set(paquets.flatMap((paquet) => [...Object.keys(paquet.dependencies ?? {}), ...Object.keys(paquet.devDependencies ?? {})])),
    scripts: [...new Set(paquets.flatMap((paquet) => Object.keys(paquet.scripts ?? {})))],
    lignesDeScripts: paquets.flatMap((paquet) => Object.values(paquet.scripts ?? {})),
    typecheckParPaquet: paquets.some((paquet) => paquet.chemin !== "package.json" && paquet.scripts?.typecheck),
    scriptsDeLaRacine,
  };
};

const GESTIONNAIRES = [
  ["pnpm-lock.yaml", "pnpm"],
  ["yarn.lock", "yarn"],
  ["bun.lock", "bun"],
  ["bun.lockb", "bun"],
];
const EXECUTEUR = { pnpm: "pnpm exec", yarn: "yarn exec", bun: "bun x", npm: "npm exec --" };
const EXECUTEUR_DU_PAQUET = { pnpm: "pnpm --filter <paquet> exec", yarn: "yarn workspace <paquet> exec", bun: "bun x", npm: "npm exec -w <paquet> --" };
const SCRIPT_DU_PAQUET = { pnpm: "pnpm --filter <paquet> run", yarn: "yarn workspace <paquet> run", bun: "bun run --filter <paquet>", npm: "npm run -w <paquet>" };
const PAQUET_DE_L_OUTIL = { biome: "@biomejs/biome", tsc: "typescript", playwright: "@playwright/test", depcruise: "dependency-cruiser", "dependency-cruise": "dependency-cruiser" };
const FICHIERS_COMPOSE = ["compose.yaml", "compose.yml", "docker-compose.yml", "docker-compose.yaml"];

const CONFIGS_D_IMPORTS = [".dependency-cruiser.js", ".dependency-cruiser.cjs", ".dependency-cruiser.mjs", ".dependency-cruiser.json"];
const VIOLATIONS_CONNUES = ".dependency-cruiser-known-violations.json";
const DOSSIERS_DE_SOURCES = ["src", "app", "apps", "packages", "lib"];
const SOURCE_JAVASCRIPT = /\.[cm]?[jt]sx?$/;
const LANCE_DEPCRUISE = /(?:^|[\s;&|/])(?:depcruise|dependency-cruiser?)(?=\s|$)/;
const FORMAT_DE_DEPCRUISE = /\s(?:--output-type|-T)[\s=]*["']?([^\s"']+)/g;
const FORMATS_QUI_JUGENT = new Set(["err", "err-long", "null", "teamcity", "azure-devops"]);
const DEPCRUISE_SANS_PASSAGE = /\s--(?:init|info|help|version)\b/;
const jugeLesImports = (ligne) => LANCE_DEPCRUISE.test(ligne) && !DEPCRUISE_SANS_PASSAGE.test(ligne) && [...ligne.matchAll(FORMAT_DE_DEPCRUISE)].every(([, format]) => FORMATS_QUI_JUGENT.has(format));

const commandeDesImports = (racine, js, gestionnaire) => {
  const script = Object.entries(js.scriptsDeLaRacine).find(([, ligne]) => jugeLesImports(ligne));
  if (script) return `${gestionnaire} run ${script[0]}`;
  const config = CONFIGS_D_IMPORTS.find((fichier) => existsSync(join(racine, fichier)));
  const dossiers = DOSSIERS_DE_SOURCES.filter((dossier) => fichiersDe(racine, `${dossier}/`).some((fichier) => SOURCE_JAVASCRIPT.test(fichier)));
  if (!js.dependances.has("dependency-cruiser") || config === undefined || dossiers.length === 0) return null;
  const connues = existsSync(join(racine, VIOLATIONS_CONNUES)) ? ["--ignore-known"] : [];
  return [EXECUTEUR[gestionnaire], "depcruise --config", config, ...connues, ...dossiers].join(" ");
};

const presents = (outils, present) => outils.filter(([outil]) => present(outil)).map(([, commande]) => commande);

const commandesJavascript = (racine, js) => {
  const gestionnaire = GESTIONNAIRES.find(([verrou]) => existsSync(join(racine, verrou)))?.[1] ?? "npm";
  const executer = (outil) => `${EXECUTEUR[gestionnaire]} ${outil}`;
  const lanceur = ["vitest", "jest", "mocha"].find((outil) => js.dependances.has(outil));
  const typecheck = js.typecheckParPaquet
    ? `${SCRIPT_DU_PAQUET[gestionnaire]} typecheck`
    : js.dependances.has("typescript") && existsSync(join(racine, "tsconfig.json"))
      ? executer("tsc -p tsconfig.json --noEmit")
      : js.scriptsDeLaRacine.typecheck
        ? `${gestionnaire} run typecheck`
        : null;
  const executeurDesTests = js.monorepo ? EXECUTEUR_DU_PAQUET[gestionnaire] : EXECUTEUR[gestionnaire];
  return {
    gestionnaire,
    cible: [
      lanceur ? `${executeurDesTests} ${lanceur === "vitest" ? "vitest run" : lanceur} <fichiers>` : "node --test <fichiers>",
      ...presents([["eslint", "eslint <fichiers>"], ["@biomejs/biome", "biome check <fichiers>"]], (paquet) => js.dependances.has(paquet)).map(executer),
    ],
    typecheck,
    architecture: commandeDesImports(racine, js, gestionnaire),
  };
};

const commandesPython = (racine) => {
  const texte = ["pyproject.toml", "requirements.txt", "requirements-dev.txt", "setup.cfg"].map((chemin) => lire(racine, chemin)).join("\n");
  const cite = (outil) => new RegExp(`\\b${outil}\\b`).test(texte);
  return {
    cible: presents([["pytest", "python -m pytest <fichiers>"], ["ruff", "ruff check <fichiers>"]], cite),
    typecheck: cite("mypy") ? "mypy <fichiers>" : null,
  };
};

const commandesPhp = (racine) => {
  const composer = json(lire(racine, "composer.json"));
  const paquets = new Set([...Object.keys(composer.require ?? {}), ...Object.keys(composer["require-dev"] ?? {})]);
  return {
    cible: presents([["phpunit/phpunit", "vendor/bin/phpunit <fichiers>"]], (paquet) => paquets.has(paquet)),
    typecheck: paquets.has("phpstan/phpstan") ? "vendor/bin/phpstan analyse <fichiers>" : null,
  };
};

const enCode = (commande) => `\`${commande}\``;

const prefixeDocker = (racine, fichierCompose, js) => {
  const projet =
    /^name:\s*["']?([^\s"']+)/m.exec(lire(racine, fichierCompose))?.[1] ??
    js.lignesDeScripts.map((ligne) => /(?:--project-name|\s-p)[\s=]+([^\s]+)/.exec(ligne)?.[1]).find(Boolean) ??
    basename(racine);
  return /[a-z0-9]+/.exec(projet.toLowerCase())[0];
};

export const profilDetecte = (racine) => {
  const js = javascriptDu(racine);
  const piles = [...(js.present ? [commandesJavascript(racine, js)] : []), commandesPython(racine), commandesPhp(racine)];
  const cible = piles.flatMap((pile) => pile.cible);
  const typecheck = piles.map((pile) => pile.typecheck).find((commande) => commande !== null);
  const architecture = piles.map((pile) => pile.architecture).find(Boolean);
  const scriptsDocker = js.scripts.filter((script) => script.startsWith("docker"));
  const gestionnaire = piles[0]?.gestionnaire ?? "npm";
  const compose = FICHIERS_COMPOSE.find((fichier) => existsSync(join(racine, fichier)));
  return {
    ...(cible.length > 0 ? { cible: cible.map(enCode).join(", ") } : {}),
    ...(typecheck ? { typecheck: enCode(typecheck) } : {}),
    ...(architecture ? { architecture } : {}),
    scriptsCibles: js.scripts.filter((script) => /e2e|integration|mutation/.test(script)),
    ...(compose
      ? {
          docker: {
            prefixe: prefixeDocker(racine, compose, js),
            compose: scriptsDocker.length > 0 ? scriptsDocker.map((script) => enCode(`${gestionnaire} run ${script}`)).join(", ") : enCode("docker compose"),
          },
        }
      : {}),
  };
};

export const propositionPour = (racine, profilsMachine = reglagesDe().profils) => {
  const { nom } = depotDe(racine, {});
  return { profil: { ...profilDetecte(racine), ...(profilsMachine[nom] ?? {}), ...profilVersionne(racine) } };
};

const OUTIL_LANCE = /\b(?:pnpm|yarn|npm)\b[^`,]*?\bexec\s+(?:--\s+)?([\w@][\w@/.-]*)|\bbun x\s+([\w@][\w@/.-]*)/g;
const SCRIPT_LANCE = /\b(?:pnpm|npm|yarn|bun)\b[^`,]*?\brun\s+([\w:.-]+)/g;

const scriptAbsent = (champ, script) => `${champ}: the script ${script} does not exist`;

const derivesDesCommandes = (champ, texte, js) => {
  if (typeof texte !== "string") return [];
  const outils = [...texte.matchAll(OUTIL_LANCE)].map(([, outil, outilBun]) => outil ?? outilBun);
  const scripts = [...texte.matchAll(SCRIPT_LANCE)].map(([, script]) => script);
  return [
    ...outils.filter((outil) => !js.dependances.has(PAQUET_DE_L_OUTIL[outil] ?? outil)).map((outil) => `${champ}: the tool ${outil} is in no package.json`),
    ...scripts.filter((script) => !js.scripts.includes(script)).map((script) => scriptAbsent(champ, script)),
  ];
};

const configAbsente = (racine, commande) => {
  const config = LANCE_DEPCRUISE.test(commande) ? /\s--config[\s=]+["']?([^\s`"'-][^\s`"']*)/.exec(commande)?.[1] : undefined;
  const dossiers = ["", ...manifestes(racine).map(({ chemin }) => dirname(chemin))];
  return config === undefined || dossiers.some((dossier) => existsSync(join(racine, dossier, config))) ? [] : [`architecture: the config ${config} does not exist`];
};

export const derivesDu = (racine) => {
  if (!existsSync(join(racine, ".claude", "counterproof.json"))) return ["no .claude/counterproof.json: /counterproof:init writes it"];
  const profil = profilVersionne(racine);
  const js = javascriptDu(racine);
  return [
    ...derivesDesCommandes("cible", profil.cible, js),
    ...derivesDesCommandes("typecheck", profil.typecheck, js),
    ...derivesDesCommandes("architecture", profil.architecture, js),
    ...configAbsente(racine, profil.architecture ?? ""),
    ...(profil.scriptsCibles ?? []).filter((script) => !js.scripts.includes(script)).map((script) => scriptAbsent("scriptsCibles", script)),
    ...(profil.docker && !FICHIERS_COMPOSE.some((fichier) => existsSync(join(racine, fichier))) ? ["docker: no compose file at the root"] : []),
    ...(profil.migrations?.dossier && !existsSync(join(racine, profil.migrations.dossier)) ? [`migrations: the folder ${profil.migrations.dossier} does not exist`] : []),
  ];
};

const constatsDu = (racine) => {
  if (!existsSync(join(racine, ".claude", "counterproof.json")) || profilVersionne(racine).architecture || manifestes(racine).length === 0) return [];
  const { architecture } = profilDetecte(racine);
  return [architecture ? `architecture: the profile lacks ${architecture}` : "architecture: no import rule, init proposes them"];
};

if (lanceDirectement(import.meta.url)) {
  const argumentsLus = process.argv.slice(2);
  const chemin = resolve(argumentsLus.find((argument) => !argument.startsWith("--")) ?? process.cwd());
  const { racine } = depotDe(chemin, {});
  if (!existsSync(chemin)) {
    process.stderr.write(`[init] ${chemin} is not a folder\n`);
    process.exitCode = 2;
  } else if (argumentsLus.includes("--verifier")) {
    const derives = derivesDu(racine);
    process.stdout.write(`DERIVE=${derives.length}\n${[...derives.map((derive) => `- ${derive}`), ...constatsDu(racine)].map((ligne) => `${ligne}\n`).join("")}`);
    process.exitCode = derives.length === 0 ? 0 : 1;
  } else {
    process.stdout.write(`${JSON.stringify(propositionPour(racine), null, 2)}\n`);
  }
}
