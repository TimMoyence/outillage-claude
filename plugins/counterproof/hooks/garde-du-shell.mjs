#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { existsSync, lstatSync, readFileSync, realpathSync, statSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path";
import { parseArgs } from "node:util";

import { PROFIL_GENERIQUE, depotDe } from "./depots.mjs";
import { demandesDeLaSession, reponsesDepuisLaDemande, transcriptionDe } from "./fichiers-du-tour.mjs";
import { lanceDirectement } from "./lancement.mjs";
import { BRANCHES_PROTEGEES, HUMAIN_PAR_DEFAUT, reglagesDe } from "./reglages.mjs";

const APRES_UN_DOLLAR = /(?:^|[^$])(?:\$\$)*\$$/;
const LITTERALES = new Set(["'", "$'"]);
const CITEES = new Set(["'", "$'", '"', "'?"]);
const ENTRE_GUILLEMETS = new Set(['"', '${"']);
const COMMENTABLES = new Set([undefined, "$(", "("]);
const PARENTHESES = new Set(["$(", "("]);
const AMBIGUITES = {
  accolade:
    "a brace `{` inside `${…}` reads differently under bash, which closes at the first `}`, than under zsh, which nests it: the guard no longer knows where the groups close. Quote the value (`\"${v:-{}\"`).",
  apostrophe:
    "an apostrophe inside `\"${…}\"` reads differently under bash, which protects `}` and `\"` in it, than under zsh, which keeps it literal: the guard no longer knows where the value closes. Take the value out of the quotes (`${v:-'a}b'}`), or escape the character (`\"${v:-a\\}b}\"`).",
  grave: "an escaped backtick inside a backtick opens a nested substitution the guard does not read: write `$( … )`.",
  barre:
    "a backslash before `\\` or `$` inside a backtick is removed before the body is read, which the guard does not follow: write `$( … )`.",
};

const lireLaCommande = (commande) => {
  let masque = "";
  let lu = "";
  let ambigu = null;
  const pile = [];
  const corps = [];
  const cache = () => pile.some(({ genre, extrait }) => extrait || CITEES.has(genre));
  const ecrire = (texte, visible = texte) => {
    lu += texte;
    masque += cache() ? "_".repeat(texte.length) : visible;
  };
  const ouvrir = (genre, rang) => {
    ecrire(commande[rang]);
    const extrait = (genre === "`" || (genre === "$(" && cache())) && !pile.some((entree) => entree.extrait);
    pile.push({ genre, debut: rang + 1, extrait });
  };
  const fermer = (genre, rang, visible) => {
    let entree = pile.pop();
    while (entree.genre !== genre) entree = pile.pop();
    if (entree.extrait) corps.push({ debut: entree.debut, fin: rang });
    ecrire(commande[rang], visible);
  };
  for (let rang = 0; rang < commande.length; rang += 1) {
    const [caractere, suivant] = [commande[rang], commande[rang + 1]];
    const sommet = pile.at(-1)?.genre;
    const dansUnGrave = pile.some(({ genre }) => genre === "`");
    const dollar = APRES_UN_DOLLAR.test(lu);
    if (caractere === "\\" && suivant !== undefined && (sommet !== "'" || (dansUnGrave && "`\\".includes(suivant)))) {
      if (dansUnGrave && suivant === "`" && !LITTERALES.has(sommet)) ambigu ??= AMBIGUITES.grave;
      if (dansUnGrave && "\\$".includes(suivant) && sommet !== "'") ambigu ??= AMBIGUITES.barre;
      ecrire("__", !cache() && suivant === "\n" ? "  " : "__");
      rang += 1;
    } else if (caractere === "`" && dansUnGrave) fermer("`", rang);
    else if (LITTERALES.has(sommet)) {
      if (caractere === "'") fermer(sommet, rang);
      else ecrire(caractere);
    } else if (caractere === "#" && COMMENTABLES.has(sommet) && !dansUnGrave && /^$|\s$/.test(lu.slice(-1))) {
      const fin = commande.indexOf("\n", rang);
      const bout = fin === -1 ? commande.length : fin;
      ecrire(" ".repeat(bout - rang));
      rang = bout - 1;
    } else if (caractere === "`") ouvrir("`", rang);
    else if (caractere === "(" && dollar) ouvrir("$(", rang);
    else if (caractere === "{" && dollar) ouvrir(ENTRE_GUILLEMETS.has(sommet) ? '${"' : "${", rang);
    else if (sommet === "'?") {
      if (caractere === "'") fermer("'?", rang);
      else {
        if ('}"'.includes(caractere)) ambigu ??= AMBIGUITES.apostrophe;
        ecrire(caractere);
      }
    } else if (sommet === '"') {
      if (caractere === '"') fermer('"', rang);
      else ecrire(caractere);
    } else if (sommet === '${"') {
      if (caractere === "}") fermer('${"', rang);
      else if (caractere === '"') ouvrir('"', rang);
      else if (caractere === "'") ouvrir("'?", rang);
      else ecrire(caractere);
    } else if (caractere === "'" || caractere === '"') ouvrir(caractere === "'" && dollar ? "$'" : caractere, rang);
    else if (caractere === "(" && PARENTHESES.has(sommet)) ouvrir("(", rang);
    else if (caractere === ")" && PARENTHESES.has(sommet)) fermer(sommet, rang);
    else if (caractere === "{" && sommet === "${") {
      ambigu ??= AMBIGUITES.accolade;
      ouvrir("${", rang);
    } else if (caractere === "}" && sommet === "${") fermer("${", rang, "_");
    else ecrire(caractere);
  }
  return { masque, corps, ambigu };
};

export const masquer = (commande) => lireLaCommande(commande).masque;

const PARTIES_DU_MOT = /\$'((?:\\[\s\S]|[^'\\])*)'?|'([^']*)'?|"((?:\\.|[^"\\])*)"?|\\([\s\S])|\$\{([A-Za-z_]\w*)\}|\$([A-Za-z_]\w*)|([^'"\\$]+|[\s\S])/g;
const ECHAPPEMENTS_ANSI_C = { a: "\x07", b: "\b", e: "\x1b", f: "\f", n: "\n", r: "\r", t: "\t", v: "\v" };
const PARTIES_ENTRE_DOUBLES = /\\([\\"$`])|\$\{([A-Za-z_]\w*)\}|\$([A-Za-z_]\w*)|([^\\$]+|[\s\S])/g;

const lireLeMot = (mot, variable = () => undefined) => {
  const developper = (tel, nom) => variable(nom) ?? tel;
  const entreDoubles = (texte) =>
    [...texte.matchAll(PARTIES_ENTRE_DOUBLES)]
      .map(([tel, echappe, accolade, nom, reste]) => echappe ?? reste ?? developper(tel, accolade ?? nom))
      .join("");
  return [...mot.matchAll(PARTIES_DU_MOT)]
    .map(([tel, ansi, simple, double, echappe, accolade, nom, reste]) => {
      if (ansi !== undefined) return ansi.replace(/\\([\s\S])/g, (_tel, lettre) => ECHAPPEMENTS_ANSI_C[lettre] ?? lettre);
      if (double !== undefined) return entreDoubles(double);
      return simple ?? echappe ?? reste ?? developper(tel, accolade ?? nom);
    })
    .join("");
};

const sansCitation = (mot) => lireLeMot(mot);

const cheminReel = (chemin) => {
  try {
    return realpathSync(chemin);
  } catch {
    return dirname(chemin) === chemin ? chemin : join(cheminReel(dirname(chemin)), basename(chemin));
  }
};

const REPERTOIRES_TEMPORAIRES = [tmpdir(), cheminReel(tmpdir()), ...["/tmp", "/private/tmp"].map((racine) => `${racine}/claude-${process.getuid()}`)];

const dansLeRepertoireTemporaire = (cible) =>
  REPERTOIRES_TEMPORAIRES.some((racine) => {
    const chemin = relative(racine, resolve(cible));
    return chemin !== "" && !chemin.startsWith("..") && !isAbsolute(chemin);
  });

const AFFECTATION = /(?:^|[\s;&|(])([A-Za-z_]\w*)=("[^"]*"|'[^']*'|\$\([^)]*\)|[^\s;&|]*)/g;

const affectationsDe = (commande, masque) =>
  [...masque.matchAll(AFFECTATION)].map((trouve) => {
    const debut = trouve.index + trouve[0].length - trouve[2].length;
    return { nom: trouve[1], valeur: commande.slice(debut, debut + trouve[2].length), position: trouve.index };
  });

const VARIABLES_DE_CHEMIN = new Map([
  ["TMPDIR", `${tmpdir()}/`],
  ["HOME", homedir()],
]);

const developpe = (mot, variables) => {
  if (/^\$\(\s*mktemp\b/.test(sansCitation(mot))) return `${tmpdir()}/mktemp`;
  return lireLeMot(mot, (nom) => variables.get(nom) ?? VARIABLES_DE_CHEMIN.get(nom));
};

const variablesAvant = (affectations, position) => {
  const variables = new Map();
  for (const { nom, valeur, position: ici } of affectations) {
    if (ici >= position) break;
    variables.set(nom, developpe(valeur, variables));
  }
  return variables;
};

const lecteurDesMots = (commande, masque) => {
  const affectations = affectationsDe(commande, masque);
  return ({ debut, masque: couvert }) => developpe(commande.slice(debut, debut + couvert.length), variablesAvant(affectations, debut));
};

const ignoreeParGit = (chemin, racine) =>
  !relative(racine, chemin).startsWith("..") && spawnSync("git", ["-C", racine, "check-ignore", "-q", chemin], { stdio: "ignore" }).status === 0;

const dansUnDepotGit = (dossier) => spawnSync("git", ["-C", dossier, "rev-parse", "--git-dir"], { stdio: "ignore" }).status === 0;

const redirectionsDe = (commande, masque) => {
  const affectations = affectationsDe(commande, masque);
  return [...masque.matchAll(/\d?>([>|&]?)\s*([^\s;|()<>]+)/g)]
    .map(([tout, operateur, mot], rang, trouves) => {
      const debut = trouves[rang].index + tout.length - mot.length;
      return { operateur, position: trouves[rang].index, cible: developpe(commande.slice(debut, debut + mot.length), variablesAvant(affectations, trouves[rang].index)) };
    })
    .filter(({ operateur, cible }) => cible !== "/dev/null" && !(operateur === "&" && /^(?:\$|(?:\d+-?|-)&*$)/.test(cible)));
};

const redirectionHorsTemporaire = (commande, masque, { lieuxAu, racine }, decalage) => {
  const permise = ({ position, cible }) => {
    const [fixe] = cible.split("$");
    return (
      fixe !== "" &&
      !fixe.startsWith("~") &&
      lieuxAu(decalage + position).every((lieu) => {
        const chemin = deplacer(lieu, `${fixe}x`);
        if (chemin === null) return false;
        const libre = dansLeRepertoireTemporaire(chemin) && (isAbsolute(fixe) || !dansUnDepotGit(lieu));
        return libre || (fixe === cible && racine !== null && ignoreeParGit(deplacer(lieu, cible), racine));
      })
    );
  };
  return redirectionsDe(commande, masque).find((redirection) => !permise(redirection))?.cible ?? null;
};

const motsDe = (commande, masque, debut, fin) =>
  [...masque.slice(debut, fin).matchAll(/\S+/g)].map((trouve) => {
    const ici = debut + trouve.index;
    return { masque: trouve[0], valeur: sansCitation(commande.slice(ici, ici + trouve[0].length)), debut: ici };
  });

const substitutionsDe = (commande, corps, segment) =>
  corps
    .filter(({ debut }) => debut >= segment.debut && debut < segment.fin)
    .flatMap(({ debut, fin }) =>
      segmentsDe(commande.slice(debut, fin)).map((interne) => ({
        ...interne,
        mots: interne.mots.map((mot) => ({ ...mot, debut: mot.debut + debut })),
        profondeur: segment.profondeur + 1 + interne.profondeur,
        horsChaine: true,
      })),
    );

const segmentsDe = (commande, { masque, corps } = lireLaCommande(commande)) => {
  const segments = [];
  let debut = 0;
  let avant = "";
  let profondeur = 0;
  const clore = (fin, lien, longueur = lien.length) => {
    const mots = motsDe(commande, masque, debut, fin);
    segments.push({ mots, texte: commande.slice(debut, fin), lien, avant, profondeur, debut, fin });
    debut = fin + longueur;
    if (mots.length > 0 || lien !== "\n") avant = lien;
    profondeur = Math.max(0, profondeur + (lien === "(" ? 1 : lien === ")" ? -1 : 0));
  };
  for (let rang = 0; rang < masque.length; rang += 1) {
    const [precedent, caractere, suivant] = [masque.charAt(rang - 1), masque.charAt(rang), masque.charAt(rang + 1)];
    if ((caractere === "|" || caractere === "&") && suivant === caractere) {
      clore(rang, caractere + suivant);
      rang += 1;
    } else if (caractere === "|" && suivant === "&") {
      clore(rang, "|", 2);
      rang += 1;
    } else if ((caractere === "|" && precedent !== ">") || "();\n".includes(caractere) || (caractere === "&" && precedent !== ">" && suivant !== ">")) clore(rang, caractere);
  }
  clore(masque.length, "");
  return segments.filter((segment) => segment.mots.length > 0).flatMap((segment) => [...substitutionsDe(commande, corps, segment), segment]);
};

const PRECOMMANDES = new Set(["rtk", "proxy", "env", "nice", "command", "builtin", "noglob", "exec", "do", "then", "else", "elif", "if", "while", "until", "!", "{"]);
const ENVELOPPES = new Map([
  ["caffeinate", { aValeur: new Set(["-t", "-w"]), positionnels: 0 }],
  ["nohup", { aValeur: new Set(), positionnels: 0 }],
  ["time", { aValeur: new Set(["-o", "--output", "-f", "--format"]), positionnels: 0 }],
  ["timeout", { aValeur: new Set(["-s", "--signal", "-k", "--kill-after"]), positionnels: 1 }],
  ["gtimeout", { aValeur: new Set(["-s", "--signal", "-k", "--kill-after"]), positionnels: 1 }],
  ["lockf", { aValeur: new Set(["-t"]), positionnels: 1 }],
]);
const REDIRECTION = /^(\d*|&)(>>?|<)/;
const OPERATEUR_DE_REDIRECTION = /^(\d*|&)(>>?|>\||<)&?$/;

const nomNu = (valeur) => (valeur.startsWith("/") ? basename(valeur) : valeur);

const declareUneFonction = (mots) => mots[0]?.valeur === "function";

const sansDeclaration = (mots) => (declareUneFonction(mots) ? mots.slice(2) : mots);

const lireCommande = (entree) => {
  const mots = sansDeclaration(entree);
  let rang = 0;
  const affectations = [];
  while (rang < mots.length && (PRECOMMANDES.has(nomNu(mots[rang].valeur)) || /^[A-Za-z_]\w*=/.test(mots[rang].masque))) {
    if (!PRECOMMANDES.has(nomNu(mots[rang].valeur))) affectations.push(mots[rang].masque.split("=")[0]);
    rang += 1;
  }
  const enveloppe = ENVELOPPES.get(nomNu(mots[rang]?.valeur ?? ""));
  if (enveloppe !== undefined) {
    let suite = rang + 1;
    while (suite < mots.length && mots[suite].valeur.startsWith("-")) suite += enveloppe.aValeur.has(mots[suite].valeur) ? 2 : 1;
    suite += enveloppe.positionnels;
    if (suite < mots.length) {
      const interne = lireCommande(mots.slice(suite));
      const verrou = nomNu(mots[rang].valeur) === "lockf" ? mots[suite - 1].valeur : interne.verrou;
      return { ...interne, verrou, affectations: [...affectations, ...interne.affectations] };
    }
  }
  const args = [];
  for (let suite = rang + 1; suite < mots.length; suite += 1) {
    if (OPERATEUR_DE_REDIRECTION.test(mots[suite].masque)) suite += 1;
    else if (!REDIRECTION.test(mots[suite].masque)) args.push(mots[suite]);
  }
  return { nom: mots[rang]?.valeur ?? "", tete: mots[rang], args, valeurs: args.map((mot) => mot.valeur), affectations };
};

const OPTIONS_GIT_A_VALEUR = new Set(["-C", "-c", "--git-dir", "--work-tree", "--exec-path", "--namespace", "--config-env", "--attr-source"]);

const lireGit = (commande) => {
  if (commande.nom !== "git") return null;
  const { valeurs } = commande;
  let rang = 0;
  const chemins = [];
  while (rang < valeurs.length && valeurs[rang].startsWith("-")) {
    if (valeurs[rang] === "-C") chemins.push(valeurs[rang + 1] ?? "");
    rang += OPTIONS_GIT_A_VALEUR.has(valeurs[rang]) ? 2 : 1;
  }
  return { verbe: valeurs[rang] ?? "", options: valeurs.slice(0, rang), args: valeurs.slice(rang + 1), chemins };
};

const deplacer = (ici, chemin) => {
  if (/[$`]/.test(chemin)) return null;
  const developpe = chemin === "~" || chemin.startsWith("~/") ? join(homedir(), chemin.slice(1)) : chemin;
  return isAbsolute(developpe) ? resolve(developpe) : ici === null ? null : resolve(ici, developpe);
};

const cibleDuCd = (valeurs, ici) => (valeurs.length === 1 && !valeurs[0].startsWith("-") ? deplacer(ici, valeurs[0]) : null);

const OPTIONS_PNPM_A_VALEUR = new Set(["-C", "--dir", "--filter", "-F", "--filter-prod", "--workspace-dir"]);

const lirePnpm = (commande) => {
  if (commande.nom !== "pnpm") return null;
  const { valeurs } = commande;
  let rang = 0;
  let cible = null;
  let recursif = false;
  while (rang < valeurs.length && valeurs[rang].startsWith("-")) {
    const [option] = valeurs[rang].split("=");
    if (["-C", "--dir"].includes(option)) cible ??= "dossier";
    if (["--filter", "-F", "--filter-prod"].includes(option)) cible = "filtre";
    if (["-r", "--recursive"].includes(option)) recursif = true;
    rang += OPTIONS_PNPM_A_VALEUR.has(valeurs[rang]) ? 2 : 1;
  }
  const decalage = valeurs[rang] === "run" ? 1 : 0;
  return { script: valeurs[rang + decalage] ?? "", reste: valeurs.slice(rang + decalage + 1), cible, recursif };
};

const OUTILS_A_VERDICT = new Set([
  "vitest", "jest", "tsc", "eslint", "biome", "prettier", "turbo", "playwright", "knip", "jscpd", "semgrep", "gitleaks",
  "depcruise", "stryker", "lhci", "lefthook", "commitlint", "prisma", "ng",
]);

const outilEffectif = (commande) => {
  const { valeurs } = commande;
  if (["npx", "pnpx", "bunx"].includes(commande.nom)) {
    const rang = valeurs.findIndex((valeur) => !valeur.startsWith("-"));
    return { outil: valeurs[rang] ?? "", args: valeurs.slice(rang + 1) };
  }
  const pnpm = lirePnpm(commande);
  if (pnpm && ["exec", "dlx"].includes(pnpm.script)) return { outil: pnpm.reste[0]?.split("/").pop() ?? "", args: pnpm.reste.slice(1) };
  if (pnpm && OUTILS_A_VERDICT.has(pnpm.script)) return { outil: pnpm.script, args: pnpm.reste };
  return { outil: commande.nom.split("/").pop(), args: valeurs };
};

const HOOK_GIT = /(^|\/)\.husky\/[\w-]+$/;

const lanceUnHookGit = (commande) => {
  if (HOOK_GIT.test(commande.nom) || (["sh", "bash", "zsh"].includes(commande.nom) && HOOK_GIT.test(commande.valeurs[0] ?? ""))) return true;
  const { outil, args } = outilEffectif(commande);
  return outil === "lefthook" && args[0] === "run";
};

const SCRIPTS_A_VERDICT =
  /^(test|lint|typecheck|build|controles|dup|duplication|e2e|knip|sca|sast|audit|doublons|db:|biome|deadcode|deps:|secrets|gate:|lhci|docker:tier|purge:verify|migration:|licenses:|artifacts:|data:)|:check$/;
const SCRIPTS_DE_GATE = /(^|\/)scripts\/(gate-|audit-|verify-|validate-|check-|count-design-debt)/;

const estUnVerdict = (commande) => {
  const pnpm = lirePnpm(commande);
  if (pnpm !== null && SCRIPTS_A_VERDICT.test(pnpm.script)) return true;
  if (OUTILS_A_VERDICT.has(outilEffectif(commande).outil) || lanceUnHookGit(commande)) return true;
  const git = lireGit(commande);
  return (
    (commande.nom === "node" && commande.valeurs.includes("--test")) ||
    (["node", "bash", "sh", "python3", "python"].includes(commande.nom) && SCRIPTS_DE_GATE.test(commande.valeurs[0] ?? "")) ||
    (commande.nom === "docker" && commande.valeurs.includes("build")) ||
    (git !== null && ["push", "commit"].includes(git.verbe))
  );
};

const positionnels = (args, aValeur) => {
  const trouves = [];
  for (let rang = 0; rang < args.length; rang += 1) {
    if (aValeur.has(args[rang])) rang += 1;
    else if (!args[rang].startsWith("-")) trouves.push(args[rang]);
  }
  return trouves;
};

const VITEST_A_VALEUR = new Set(["-t", "--testNamePattern", "--project", "--reporter", "-c", "--config", "-r", "--root", "--dir", "--shard", "--outputFile", "--pool", "--environment", "--exclude", "--mode", "--maxWorkers", "--bail", "--retry", "--testTimeout"]);
const JEST_A_VALEUR = new Set(["-c", "--config", "-t", "--testNamePattern", "--testPathPattern", "--testPathIgnorePatterns", "--selectProjects", "--maxWorkers", "-w", "--coverageDirectory", "--reporters", "--testTimeout", "--rootDir", "--coverageReporters", "--collectCoverageFrom", "--outputFile", "--shard", "--seed"]);
const ESLINT_A_VALEUR = new Set(["-c", "--config", "-f", "--format", "-o", "--output-file", "--rule", "--ext", "--max-warnings", "--cache-location", "--ignore-pattern", "--parser", "--plugin"]);
const PLAYWRIGHT_A_VALEUR = new Set(["-c", "--config", "-g", "--grep", "--grep-invert", "--project", "-j", "--workers", "--reporter", "--retries", "--repeat-each", "--timeout", "--max-failures", "--output", "--shard"]);
const SOUS_COMMANDES_VITEST = new Set(["run", "related", "watch", "dev", "bench"]);
const SOUS_COMMANDES_BIOME = new Set(["check", "format", "lint", "ci"]);

const visePeuDeFichiers = (args, aValeur, sousCommandes = new Set()) => {
  const fichiers = positionnels(args, aValeur).filter((mot) => !sousCommandes.has(mot));
  return fichiers.length > 0 && !fichiers.includes(".");
};

const configurationDe = (args) => {
  const rang = args.findIndex((arg) => arg === "-c" || arg === "--config");
  if (rang !== -1) return args[rang + 1] ?? "";
  return args.find((arg) => arg.startsWith("--config="))?.slice("--config=".length) ?? "";
};

const suitePlaywright = (args) => {
  const [sousCommande, ...fichiers] = positionnels(args, PLAYWRIGHT_A_VALEUR);
  if (sousCommande !== "test" || fichiers.length > 0) return false;
  if (args.some((arg) => ["-g", "--grep"].includes(arg) || arg.startsWith("--grep="))) return false;
  const configuration = configurationDe(args);
  return configuration === "" || /(^|\/)playwright\.config\.\w+$/.test(configuration);
};

const suiteDeLOutil = ({ outil, args }) => {
  if (outil === "vitest") return !visePeuDeFichiers(args, VITEST_A_VALEUR, SOUS_COMMANDES_VITEST) && !configurationDe(args).includes("integration");
  if (outil === "jest") return !visePeuDeFichiers(args, JEST_A_VALEUR);
  if (outil === "eslint") return !visePeuDeFichiers(args, ESLINT_A_VALEUR);
  if (outil === "biome") return args.some((arg) => ["--write", "--fix", "--apply"].includes(arg)) && !visePeuDeFichiers(args, new Set(), SOUS_COMMANDES_BIOME);
  if (outil === "playwright") return suitePlaywright(args);
  if (outil !== "turbo") return false;
  const filtre = args.some((arg) => arg.startsWith("--filter") || arg === "-F");
  return !filtre || positionnels(args, new Set(["--filter", "-F"])).some((tache) => /^(test|lint)(:|$)/.test(tache));
};

const suiteDuScript = (pnpm, permis) => {
  if (permis.includes(pnpm.script)) return false;
  if (/^(test|lint|e2e)(:|$)/.test(pnpm.script)) return true;
  if (/^(typecheck|build)(:|$)/.test(pnpm.script)) return pnpm.cible === null || pnpm.recursif;
  return pnpm.script === "biome:format" && pnpm.reste.length === 0;
};

const estUneSuite = (commande, permis) => {
  const pnpm = lirePnpm(commande);
  return (pnpm !== null && suiteDuScript(pnpm, permis)) || suiteDeLOutil(outilEffectif(commande)) || lanceUnHookGit(commande);
};

const segmentsAvant = (segments, verbe) => {
  const marques = new Set();
  let versLeVerbe = false;
  for (let rang = segments.length - 1; rang >= 0; rang -= 1) {
    const segment = segments[rang];
    if (segment.horsChaine) continue;
    if (versLeVerbe && segment.lien === "&&") marques.add(segment);
    else versLeVerbe = false;
    if (lireGit(lireCommande(segment.mots))?.verbe === verbe) versLeVerbe = true;
  }
  return marques;
};

const suiteEntiere = (segment, commande, { profil, avantUnCommit, avantUnPush, demandes, humain }) => {
  if (!estUneSuite(commande, profil.scriptsCibles) || avantUnCommit.has(segment) || avantUnPush.has(segment)) return null;
  if (commande.affectations.includes("SUITE_DEMANDE"))
    return demandes === undefined || suiteAccordee(demandes)
      ? null
      : `${humain} does not ask for the full suite in this session, or their last word on it withdrew it: while working, run only what you touched — ${profil.cible}.`;
  return (
    `full suite outside a commit or a push: while working, run only what you touched — ${profil.cible}. ` +
    "The full suite runs once before the push, and the pre-push hook plays it; without one, it runs chained before the push or the commit, which only goes out if it is green: " +
    '`LOG=<scratchpad>/suite.log; <suite> > "$LOG" 2>&1 && git push; echo "EXIT=$?"`. ' +
    `If ${humain} asks for the full suite by name in this session, prefix \`SUITE_DEMANDE=1\`.`
  );
};

const binaireEtranger = (_segment, commande, { profil }) => {
  const refus =
    `the typecheck goes through the repository's scripts, with the package's tsc and tsconfig: ${profil.typecheck}. ` +
    "An `npx` may download another binary than the repository's; a repository tool runs with `pnpm exec <tool>`.";
  if (["npx", "pnpx"].includes(commande.nom)) return refus;
  const { outil, args } = outilEffectif(commande);
  return outil === "tsc" && !args.some((arg) => ["-p", "--project", "-b", "--build"].includes(arg) || arg.startsWith("--project=")) ? refus : null;
};

const mutation = (_segment, commande, { profil, humain }) => {
  if (!profil.strykerEnPause || commande.affectations.includes("STRYKER_DEMANDE")) return null;
  const lance =
    lirePnpm(commande)?.script === "test:mutation" ||
    outilEffectif(commande).outil === "stryker" ||
    (commande.nom === "node" && commande.valeurs.some((valeur) => valeur.endsWith("stryker-serial.mjs")));
  return lance
    ? `Stryker is paused in this repository, and "do everything" does not cover it. It only runs if ${humain} asks for it by name in this turn: then prefix \`STRYKER_DEMANDE=1\`.`
    : null;
};

const estEtendu = (arg) => arg === "--extended-regexp" || (/^-[a-zA-Z]+$/.test(arg) && arg.includes("E"));

const ANCRE_IGNOREE_PAR_ERE = /(?:^|[^\\])(?:\\\\)*\\[<>b]/;

const grepGitEtendu = (_segment, commande) => {
  const git = lireGit(commande);
  if (git?.verbe !== "grep") return null;
  const fin = git.args.indexOf("--");
  const avantLesChemins = fin === -1 ? git.args : git.args.slice(0, fin);
  return avantLesChemins.some(estEtendu) && avantLesChemins.some((arg) => ANCRE_IGNOREE_PAR_ERE.test(arg))
    ? "`git grep -E` ignores `\\b`, `\\<` and `\\>` and silently returns zero lines: `git grep -P` with `\\b`, or `git grep -w <word>`."
    : null;
};

const poseLePipefail = (segment) => {
  const { nom, valeurs } = lireCommande(segment.mots);
  return nom === "set" && valeurs.some((valeur, rang) => valeur === "pipefail" && /^-[a-z]*o$/.test(valeurs[rang - 1] ?? ""));
};

const segmentsAuCodeGarde = (segments) => new Set(segments.filter((_segment, rang) => segments.slice(0, rang).some(poseLePipefail)));

const verdictDerriereUnPipe = (segment, commande, { codeGarde }) =>
  segment.lien === "|" && !codeGarde.has(segment) && estUnVerdict(commande)
    ? 'a verdict is never read behind a pipe, the `$?` would be the last link\'s (a push read as "0" on a failure): `<command> > "$LOG" 2>&1; echo "EXIT=$?"`, then `grep` on the log, or `set -o pipefail; <command> | tail; echo "EXIT=$?"`.'
    : null;

const verdictParXargs = (_segment, commande) =>
  commande.nom === "xargs" && commande.valeurs.some((valeur) => OUTILS_A_VERDICT.has(valeur.split("/").pop()) || valeur === "pnpm")
    ? 'xargs runs the tool without a file on an empty input, so the whole package, and crushes its exit code: pass the list as arguments, `$F` or an array `"${F[@]}"`.'
    : null;

const VARIABLES_DE_SAUT = /^(HUSKY|LEFTHOOK|LEFTHOOK_SKIP|LEFTHOOK_EXCLUDE|SKIP_PRE\w*|GIT_CONFIG\w*)$/;
const EXPORTEURS = new Set(["export", "declare", "typeset"]);
const GESTES_DE_SECTION = new Set(["--remove-section", "--rename-section", "remove-section", "rename-section"]);

const nomsAffectes = (commande) => [
  ...commande.affectations,
  ...(EXPORTEURS.has(commande.nom) ? commande.valeurs.filter((valeur) => !valeur.startsWith("-")).map((valeur) => valeur.split("=")[0]) : []),
];

const VARIABLES_DU_DEPOT = /^GIT_(DIR|WORK_TREE)$/;

const reunir = (...lieux) => {
  const [ici, ...autres] = new Set(lieux.flatMap((lieu) => [lieu.ici, ...lieu.autres]));
  return { ici, autres };
};

const LIENS_ALTERNATIFS = new Set(["||", ")"]);

const apresLeGroupe = (dehors, dedans, avant, lien) => {
  if (["|", "&"].includes(lien)) return dehors;
  if (LIENS_ALTERNATIFS.has(avant)) return reunir(dedans, dehors);
  return avant === "|" && dedans.ici !== dehors.ici ? { ici: null, autres: [] } : dedans;
};

const BOUCLES = new Set(["while", "until", "for", "select", "repeat", "foreach"]);

const OUVRANTS = new Set(["{", "if", ...BOUCLES]);

const FERMANTS = new Set(["}", "fi", "done"]);

const ALTERNANCES = new Set(["else", "elif"]);

const enteteDe = (entree) => {
  const mots = sansDeclaration(entree);
  const tete = mots.findIndex(({ valeur }) => !PRECOMMANDES.has(valeur));
  return mots.slice(0, tete === -1 ? mots.length : tete + 1).map(({ valeur }) => valeur);
};

const ouvertures = (mots) => enteteDe(mots).filter((mot) => OUVRANTS.has(mot));

const fermeUnGroupe = (mots) => FERMANTS.has(lireCommande(mots).tete?.masque) || mots.at(-1)?.masque === "}";

const fonctionDeclaree = ({ mots, lien }) => (declareUneFonction(mots) ? mots[1]?.valeur : lien === "(" && mots.length === 1 ? mots[0].valeur : undefined);

const corpsDe = (segments, rang) => {
  const { mots, lien, profondeur } = segments[rang];
  let debut = rang;
  while (segments[debut - 1]?.horsChaine) debut -= 1;
  let ouverts = 0;
  for (let fin = lien === "(" || sansDeclaration(mots).length === 0 ? rang + 1 : rang; fin < segments.length; fin += 1) {
    ouverts += ouvertures(segments[fin].mots).length - (fermeUnGroupe(segments[fin].mots) ? 1 : 0);
    const suivant = segments.slice(fin + 1).find((segment) => !segment.horsChaine);
    if (ouverts <= 0 && !(suivant?.profondeur > profondeur)) return segments.slice(debut, fin + 1);
  }
  return segments.slice(debut);
};

const avecLesAppels = (segments) => {
  const fonctions = new Map();
  for (const [rang, segment] of segments.entries()) {
    const nom = fonctionDeclaree(segment);
    if (nom !== undefined) fonctions.set(nom, [...(fonctions.get(nom) ?? []), { profondeur: segment.profondeur, corps: corpsDe(segments, rang) }]);
  }
  const deplier = (liste, appeles) =>
    liste.flatMap((appel) => {
      const { nom } = lireCommande(appel.mots);
      if (nom === fonctionDeclaree(appel) || !fonctions.has(nom) || appeles.includes(nom)) return [appel];
      const copies = fonctions.get(nom).flatMap(({ profondeur, corps }) =>
        deplier(
          corps.map((segment) => ({ ...segment, profondeur: Math.max(appel.profondeur, appel.profondeur + segment.profondeur - profondeur) })),
          [...appeles, nom],
        ),
      );
      return [...copies.map((copie) => ({ ...copie, horsChaine: true })), { ...appel, copies: copies.length }];
    });
  return deplier(segments, []);
};

const PERSISTANTS = new Set(["trap", "alias"]);
const DEPLACEURS = new Set(["pushd", "popd", "chdir", "eval", "source", ".", "return", "repeat", ...PERSISTANTS]);

const deplaceSansSeLire = (nom) => DEPLACEURS.has(nom) || nom.startsWith("-") || /[$`]/.test(nom);

const dossiersDesSegments = (segments, cwd) => {
  const pile = [{ ici: cwd, autres: [], gitDir: false, flou: false, definitif: false, sousCondition: false }];
  const groupes = [];
  const lieuxLus = [];
  let corpsAttendu = false;
  return segments.map(({ mots, avant: lu, lien, profondeur, copies = 0 }, rang) => {
    pile.length = Math.min(pile.length, profondeur + 1);
    while (pile.length <= profondeur) pile.push(pile.at(-1));
    while ((groupes.at(-1)?.profondeur ?? -1) > profondeur) groupes.pop();
    const avant = corpsAttendu || declareUneFonction(mots) ? ")" : lu;
    corpsAttendu = declareUneFonction(mots) && mots.length <= 2;
    const entete = enteteDe(mots);
    const si = groupes.at(-1);
    if (si?.issues !== undefined && entete.includes("then")) si.depart = reunir(si.depart, pile.at(-1));
    if (si?.issues !== undefined && entete.some((mot) => ALTERNANCES.has(mot))) {
      si.issues.push(pile.at(-1));
      pile[pile.length - 1] = { ...pile.at(-1), ici: si.depart.ici, autres: si.depart.autres };
    }
    const etat = pile.at(-1);
    for (const ouvrant of ouvertures(mots))
      groupes.push({ avant, dehors: etat, profondeur, rang, boucle: BOUCLES.has(ouvrant), ...(ouvrant === "if" ? { issues: [], depart: etat } : {}) });
    const lue = lireCommande(mots);
    const nomme = nomsAffectes(lue).some((nom) => VARIABLES_DU_DEPOT.test(nom));
    const vers = (ici) => {
      const cible = cibleDuCd(lue.valeurs, ici);
      return cible !== null && estUnDossier(cible) ? cible : null;
    };
    const { ici, autres } = lue.nom === "cd" ? apresLeGroupe(etat, reunir({ ici: vers(etat.ici), autres: etat.autres.map(vers) }), avant, lien) : etat;
    const flou = etat.flou || (etat.sousCondition && lu !== "&&");
    const illisible = deplaceSansSeLire(lue.nom);
    const boucle = illisible || lue.nom === "cd" ? groupes.find((groupe) => groupe.boucle && groupe.profondeur === profondeur) : undefined;
    const cdCertain =
      lue.nom === "cd" && ici !== null && isAbsolute(lue.valeurs[0]) && groupes.length === 0 && ["", ";", "\n"].includes(lu) && !["|", "&"].includes(lien);
    pile[pile.length - 1] = {
      ici,
      autres,
      gitDir: etat.gitDir || (nomme && (EXPORTEURS.has(lue.nom) || lue.nom === "")),
      definitif: etat.definitif || PERSISTANTS.has(lue.nom),
      flou: illisible || boucle !== undefined || etat.definitif || (flou && !cdCertain),
      sousCondition: lu === "&&" && (etat.sousCondition || lue.nom === "cd"),
    };
    const groupe = fermeUnGroupe(mots) ? groupes.pop() : undefined;
    if (groupe !== undefined) {
      const sortie = apresLeGroupe(groupe.dehors, reunir(...(groupe.issues ?? []), pile.at(-1)), groupe.avant, lien);
      pile[pile.length - 1] = { ...pile.at(-1), ici: sortie.ici, autres: sortie.autres };
    }
    const lieux = flou ? [null] : [etat.ici, ...etat.autres, ...(groupe === undefined ? [] : [groupe.dehors.ici, ...groupe.dehors.autres])];
    lieuxLus.push([...lieux, ...(copies > 0 ? lieuxLus[rang - copies] : [])]);
    if (boucle !== undefined && !boucle.relue) {
      lieuxLus.slice(boucle.rang).forEach((lus) => lus.push(null));
      boucle.relue = true;
    }
    return { ici: etat.ici, autres: etat.autres, gitDir: etat.gitDir || nomme, lieux: lieuxLus[rang] };
  });
};

const rangsAu = (segments, position) => {
  const couvrants = segments.flatMap(({ mots }, rang) =>
    mots.filter(({ debut, masque }) => debut <= position && position < debut + masque.length).map(({ debut }) => ({ debut, rang })),
  );
  const interne = Math.max(...couvrants.map(({ debut }) => debut));
  return couvrants.filter(({ debut }) => debut === interne).map(({ rang }) => rang);
};

const lieuxDes = (segments, dossiers) => (position) => {
  const rangs = rangsAu(segments, position);
  return rangs.length === 0 ? [null] : rangs.flatMap((rang) => dossiers[rang].lieux);
};

const dossierDuGit = ({ options, chemins }, { ici, gitDir }) =>
  gitDir || options.some((option) => /^--(git-dir|work-tree)\b/.test(option)) ? null : chemins.reduce(deplacer, ici);

const VERBES_DU_DEPOT = new Set(["add", "rm", "mv", "restore", "commit"]);

const depotIllisible = (_segment, commande, { illisible }) =>
  illisible && VERBES_DU_DEPOT.has(lireGit(commande)?.verbe)
    ? "the folder this git runs in cannot be read before execution (`cd` to a missing target, a variable, an option or no argument, `-C` with a variable, `--git-dir`, `--work-tree`, `GIT_DIR`, `GIT_WORK_TREE`): " +
      "the guard does not know which repository it touches. `cd <existing folder> && git …` or `git -C <literal folder> …`."
    : null;

const contexteDuSegment = (lue, etat, contexte, depotDuDossier) => {
  const git = lireGit(lue);
  if (git === null) return contexte;
  const dossier = dossierDuGit(git, etat);
  if (dossier === null) return { ...contexte, illisible: true };
  return dossier === contexte.cwd ? contexte : { ...contexte, ...depotDuDossier(dossier), cwd: dossier };
};

const reecritLaSectionCore = ({ verbe, args }) =>
  verbe === "config" && args.some((arg) => GESTES_DE_SECTION.has(arg)) && args.some((arg) => /^core$/i.test(arg));

const CLE_DES_HOOKS = /core\.hookspath/i;
const LECTURE_DE_CONFIG = new Set(["--get", "--get-all", "--local", "--global", "--system", "--worktree", "--show-origin", "--show-scope"]);

const litLesHooks = ({ verbe, args }) => {
  const options = (args[0] === "get" ? args.slice(1) : args).slice(0, -1);
  return verbe === "config" && /^core\.hookspath$/i.test(args.at(-1) ?? "") && options.every((arg) => LECTURE_DE_CONFIG.has(arg));
};

const estUnMessage = (args, rang) => ["-m", "--message"].includes(args[rang - 1]) || args[rang].startsWith("--message=");

const ecritLaCleDesHooks = (git) =>
  git.options.some((option) => CLE_DES_HOOKS.test(option)) ||
  (!GIT_EN_LECTURE.has(git.verbe) &&
    !litLesHooks(git) &&
    git.args.some((arg, rang) => CLE_DES_HOOKS.test(arg) && !(git.verbe === "commit" && estUnMessage(git.args, rang))));

const contournementDesHooks = (_segment, commande, { segments }) => {
  const git = lireGit(commande);
  const avecGit = segments.some((segment) => lireGit(lireCommande(segment.mots)) !== null);
  const sautDeHook =
    nomsAffectes(commande).some((nom) => VARIABLES_DE_SAUT.test(nom) || (nom === "SKIP" && avecGit)) ||
    (git !== null && (ecritLaCleDesHooks(git) || reecritLaSectionCore(git))) ||
    (git !== null && !GIT_EN_LECTURE.has(git.verbe) && git.args.includes("--no-verify")) ||
    (git?.verbe === "commit" && git.args.some((arg) => /^-[a-zA-Z]*n[a-zA-Z]*$/.test(arg)));
  return sautDeHook
    ? "the repository's hooks are never bypassed (`--no-verify`, `-n`, `HUSKY`, `LEFTHOOK*`, `SKIP_PRE_*`, `SKIP`, `GIT_CONFIG_*`, writing `core.hooksPath`, the `core` section removed or renamed): " +
        "a pre-commit or pre-push red gets fixed. Reading passes: `git config --get core.hooksPath`."
    : null;
};

const VERBES_GIT_QUI_ECRIVENT = new Set(["add", "commit", "mv", "rm", "push", "restore"]);
const ERREUR_JETEE = [/(^|\s)(2|&)>\s*\/dev\/null/, /(^|\s)>\s*\/dev\/null.*\s2>&1/];

const ecritureGitMuette = (segment, commande) =>
  VERBES_GIT_QUI_ECRIVENT.has(lireGit(commande)?.verbe) && ERREUR_JETEE.some((motif) => motif.test(segment.texte))
    ? "the error of a git write never goes to /dev/null: a silent `git add` on an already renamed path once let a commit leave without its files. The output goes to the log, `> \"$LOG\" 2>&1; echo \"EXIT=$?\"`."
    : null;

const tuerieParMotif = (_segment, commande) =>
  ["pkill", "killall"].includes(commande.nom) || (commande.nom === "xargs" && commande.valeurs[0] === "kill")
    ? "a process is killed only by its pid, read in the repository (`pgrep -fl`, then `kill <pid>`): a `pkill -f \"git push\"` once killed another project's push on the machine."
    : null;

const AJOUTS_EN_MASSE = new Set(["-A", "--all", ".", "-u", "--update", "-N", "--intent-to-add", "-p", "--patch", "-i", "--interactive", ":/", "--no-ignore-removal"]);

const estUnDossier = (chemin) => {
  try {
    return statSync(chemin).isDirectory();
  } catch {
    return false;
  }
};

const fusionEnCours = (dossier) => spawnSync("git", ["-C", dossier, "rev-parse", "-q", "--verify", "MERGE_HEAD"], { stdio: "ignore" }).status === 0;

const fichierDePathspecs = (args) => {
  const rang = args.findIndex((arg) => arg === "--pathspec-from-file" || arg.startsWith("--pathspec-from-file="));
  return rang === -1 ? undefined : args[rang].includes("=") ? args[rang].slice(args[rang].indexOf("=") + 1) : (args[rang + 1] ?? "");
};

const listeDe = (base, fichier, nul) => {
  try {
    return readFileSync(resolve(base, fichier), "utf8")
      .split(nul ? "\0" : /\r?\n/)
      .filter((chemin) => chemin !== "");
  } catch {
    return null;
  }
};

const sansChemin = (args, base) => {
  const fichier = fichierDePathspecs(args);
  if (fichier === undefined) return !args.includes("--") || args.at(-1) === "--";
  return fichier === "-" || listeDe(base, fichier, args.includes("--pathspec-file-nul"))?.length === 0;
};

const OPTIONS_DE_RESTAURATION = { source: { type: "string", short: "s" }, staged: { type: "boolean", short: "S" }, worktree: { type: "boolean", short: "W" } };

const restaurationLue = (args) => {
  try {
    return parseArgs({ args, options: OPTIONS_DE_RESTAURATION, allowPositionals: true });
  } catch {
    return null;
  }
};

const absentDe = (racine, nom) => {
  const parties = nom.split("/");
  for (const rang of parties.keys()) {
    const etat = lstatSync(join(racine, ...parties.slice(0, rang + 1)), { throwIfNoEntry: false });
    if (etat?.isDirectory() !== true) return etat === undefined;
  }
  return false;
};

const restaurable = (base, chemin) => {
  if (/[*?[]/.test(chemin)) return false;
  const racine = resolve(base, sortieDeGit(base, ["rev-parse", "--show-cdup"]).stdout.trim());
  const nom = relative(racine, resolve(base, chemin));
  const [arbre = ""] = cheminsDe(sortieDeGit(base, ["ls-tree", "-z", "--full-name", "HEAD", "--", chemin]).stdout);
  const [, mode, objet] = /^(\d+) blob (\w+)\t/.exec(arbre) ?? [];
  return (
    arbre === `${mode} blob ${objet}\t${nom}` &&
    cheminsDe(sortieDeGit(base, ["ls-files", "-z", "-s", "--full-name", "--", chemin]).stdout).every((entree) => entree === `${mode} ${objet} 0\t${nom}`) &&
    absentDe(racine, nom)
  );
};

const restaureDesAbsents = (args, base) => {
  const lue = restaurationLue(args);
  return lue !== null && [undefined, "HEAD"].includes(lue.values.source) && lue.positionals.length > 0 && lue.positionals.every((chemin) => restaurable(base, chemin));
};

const GESTES_GIT_REFUSES = {
  stash: (args) => !["list", "show"].includes(args[0]),
  clean: () => true,
  rm: (args, _base, partage) => partage || args.some((arg) => arg === "--cached" || arg === "." || /[*?]/.test(arg)),
  add: (args, base) => args.some((arg) => AJOUTS_EN_MASSE.has(arg) || /[*?]/.test(arg) || estUnDossier(resolve(base, arg))),
  commit: (args, base) => args.some((arg) => arg === "--all" || /^-[a-zA-Z]*a/.test(arg)) || (sansChemin(args, base) && !fusionEnCours(base)),
  restore: (args, base, partage) =>
    !args.some((arg) => ["--staged", "-S"].includes(arg)) || (args.some((arg) => ["--worktree", "-W"].includes(arg)) && (partage || !restaureDesAbsents(args, base))),
  checkout: (args) => args.includes("--") || args.includes("."),
  reset: (args) => args.some((arg) => ["--hard", "--keep", "--merge"].includes(arg)),
};

const gesteGit = (_segment, commande, { cwd, profil }) => {
  const git = lireGit(commande);
  const partage = profil.arbrePartage === true;
  const refuse = git && Object.hasOwn(GESTES_GIT_REFUSES, git.verbe) ? GESTES_GIT_REFUSES[git.verbe] : null;
  if (!refuse?.(git.args, cwd, partage)) return null;
  return (
    `\`git ${git.verbe}\` in this form discards uncommitted work or carries files nobody re-read` +
    (partage ? ", the neighbouring sessions' included (shared tree). " : ". ") +
    "Name the files: `git add <new files>`, then `git commit -F <msg> -- <paths>`; " +
    (partage ? "a file is deleted by `rm`, then enters the commit by its path" : "a tracked file is deleted by `git rm <file>`") +
    "; `git restore --staged <f>` alone removes from the index" +
    (partage ? "." : "; a tracked file missing from the tree is restored, file by file, with `git restore --source=HEAD --staged --worktree -- <f>`.")
  );
};

const sortieDeGit = (dossier, args) => spawnSync("git", ["-C", dossier, ...args], { encoding: "utf8", maxBuffer: 1 << 26 });

const cheminsDe = (sortie) => sortie.split("\0").filter((chemin) => chemin !== "");

const lignesDe = (sortie, prefixe) =>
  sortie
    .split("\n")
    .filter((ligne) => ligne !== "")
    .map((ligne) => {
      const [chemin, numero, ...texte] = ligne.split("\0");
      return { citant: chemin.slice(prefixe.length), ligne: Number(numero), texte: texte.join("\0") };
    });

const citation = (chemin, fin = "") =>
  new RegExp(`(?:^|[^\\w.\\-/~@+])(?:\\./|/|@)?${chemin.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}${fin}(?![/.]?[\\w-])`);

const parentsDe = (chemin) =>
  chemin
    .split("/")
    .slice(0, -1)
    .map((_, rang, morceaux) => morceaux.slice(0, rang + 1).join("/"));

const retiresDuCommit = (cwd, fichiers) => {
  const suivis = [
    ...cheminsDe(sortieDeGit(cwd, ["ls-files", "-z", "--full-name", "--", ":/"]).stdout),
    ...cheminsDe(sortieDeGit(cwd, ["ls-tree", "-r", "-z", "--name-only", "--full-tree", "HEAD"]).stdout),
  ];
  const habites = new Set(suivis.filter((chemin) => !fichiers.has(chemin)).flatMap(parentsDe));
  return [
    ...[...fichiers].map((chemin) => ({ chemin, cherche: chemin, motif: citation(chemin) })),
    ...[...new Set([...fichiers].flatMap(parentsDe))]
      .filter((dossier) => !habites.has(dossier))
      .map((dossier) => ({ chemin: `${dossier}/`, cherche: dossier, motif: citation(dossier, dossier.includes("/") ? "/?" : "/") })),
  ];
};

const citesSurLaLigne = (retires, texte) => {
  const cites = retires.filter(({ motif }) => motif.test(texte));
  return cites.filter(({ chemin }) => !chemin.endsWith("/") || !cites.some((autre) => autre.chemin !== chemin && autre.chemin.startsWith(chemin)));
};

const CITATIONS_MONTREES = 20;

const citantsLus = (segment, commande) =>
  commande.affectations.includes("CITANTS_LUS") ? segment.mots.find(({ valeur }) => valeur.startsWith("CITANTS_LUS="))?.valeur.slice("CITANTS_LUS=".length) : null;

const GESTES_ILLISIBLES = new Set(["mv", "unlink", "rmdir", "trash", "xargs"]);

const OPTIONS_QUI_RETIRENT = new Set(["-delete", "-exec", "-execdir", "-ok"]);

const cheminsDuGeste = (valeurs) => {
  const borne = valeurs.indexOf("--");
  return [...(borne === -1 ? valeurs : valeurs.slice(0, borne)).filter((valeur) => !valeur.startsWith("-")), ...(borne === -1 ? [] : valeurs.slice(borne + 1))];
};

const retraitsEnchaines = (segments, dossiers, jusqua, cwd, inclut) => {
  const retraits = { arbre: [], index: [], ajouts: [] };
  for (const [rang, segment] of segments.slice(0, jusqua).entries()) {
    const lue = lireCommande(segment.mots);
    const nom = basename(lue.nom);
    const git = lireGit(lue);
    const geste = git === null ? (nom === "rm" ? "arbre" : null) : git.verbe === "rm" ? "index" : inclut && git.verbe === "add" ? "ajouts" : null;
    const ici = git === null ? dossiers[rang].ici : dossierDuGit(git, dossiers[rang]);
    const absolus = geste === null ? [] : cheminsDuGeste(git?.args ?? lue.valeurs).map((chemin) => (/[*?[{]|^:/.test(chemin) ? null : deplacer(ici, chemin)));
    if (GESTES_ILLISIBLES.has(nom) || git?.verbe === "mv" || (nom === "find" && lue.valeurs.some((valeur) => OPTIONS_QUI_RETIRENT.has(valeur))) || absolus.includes(null))
      return { illisible: segment.texte.trim() };
    if (geste !== null) retraits[geste].push(...absolus.map((absolu) => relative(cwd, absolu) || "."));
  }
  return retraits;
};

const ecritAvant = (segments, dossiers, jusqua, cible) =>
  cible !== null &&
  segments.slice(0, jusqua).some((segment, rang) => segment.mots.some(({ valeur }) => deplacer(dossiers[rang].ici, valeur.replace(/^(\d*|&)?>>?\|?/, "")) === cible));

const citationsDuRetrait = (segment, commande, { cwd, profil, segments, dossiers }) => {
  const git = lireGit(commande);
  if (git?.verbe !== "commit") return null;
  const rang = segments.indexOf(segment);
  const fichier = fichierDePathspecs(git.args);
  if (fichier !== undefined && (/[$`]/.test(fichier) || ecritAvant(segments, dossiers, rang, deplacer(cwd, fichier))))
    return `this commit reads its paths from \`${fichier}\`, which a step of the same command writes or whose name cannot be read before execution: write the list alone, then the commit.`;
  const borne = git.args.indexOf("--");
  const chemins = fichier !== undefined ? (listeDe(cwd, fichier, git.args.includes("--pathspec-file-nul")) ?? []) : borne === -1 ? [] : git.args.slice(borne + 1);
  const fusion = chemins.length === 0 && fusionEnCours(cwd);
  if (chemins.length === 0 && !fusion) return null;
  const inclut = fusion || (borne === -1 ? git.args : git.args.slice(0, borne)).some((arg) => arg === "--include" || /^-[a-zA-Z]*i/.test(arg));
  const supprimes = (...args) => sortieDeGit(cwd, ["diff", "--no-renames", "--name-only", "-z", "--diff-filter=D", ...args]);
  const illisible = chemins.find((chemin) => /[$`]/.test(chemin));
  if (illisible !== undefined)
    return supprimes("HEAD").stdout === ""
      ? null
      : `a path of this commit cannot be read before execution (\`${illisible}\`) and the tree carries a deletion against HEAD: name the paths literally, or pass them through \`--pathspec-from-file=<file>\`.`;
  const duTravail = fusion ? supprimes("--cached", "HEAD") : supprimes("HEAD", "--", ...chemins);
  if (duTravail.status !== 0) return null;
  const enchaines = retraitsEnchaines(segments, dossiers, rang, cwd, inclut);
  if (enchaines.illisible !== undefined)
    return `this commit follows a step that removes or moves paths the guard cannot read before execution (\`${enchaines.illisible}\`): run that step alone, then the commit.`;
  const suivis = (liste, ...options) => liste.flatMap((chemin) => cheminsDe(sortieDeGit(cwd, ["ls-files", "-z", "--full-name", ...options, "--", chemin]).stdout));
  const duCommit = new Set(suivis(chemins));
  const arbre = suivis(enchaines.arbre);
  const index = suivis(enchaines.index);
  const fichiers = new Set([
    ...cheminsDe(duTravail.stdout),
    ...[...arbre, ...index].filter((chemin) => duCommit.has(chemin)),
    ...(inclut
      ? [...cheminsDe(supprimes("--cached", "HEAD").stdout), ...index, ...suivis(enchaines.ajouts, "--deleted"), ...suivis(enchaines.ajouts).filter((chemin) => arbre.includes(chemin))]
      : []),
  ]);
  if (fichiers.size === 0) return null;
  const retires = retiresDuCommit(cwd, fichiers);
  const chercher = (...args) => sortieDeGit(cwd, ["grep", "-n", "-z", "--full-name", "-I", "-F", ...retires.flatMap(({ cherche }) => ["-e", cherche]), ...args]).stdout;
  const citations = [
    ...(fusion ? [] : lignesDe(chercher("--", ...chemins), "")),
    ...lignesDe(chercher(inclut ? "--cached" : "HEAD", "--", ":/"), inclut ? "" : "HEAD:").filter(({ citant }) => !duCommit.has(citant)),
  ]
    .filter(({ citant, texte }) => !fichiers.has(citant) && !/ignore$/.test(basename(citant)) && !/\bgit (log|show)\b/.test(texte))
    .flatMap(({ citant, ligne, texte }) => citesSurLaLigne(retires, texte).map(({ chemin }) => ({ citant, ligne, retire: chemin })))
    .sort((a, b) => a.citant.localeCompare(b.citant) || a.ligne - b.ligne || a.retire.localeCompare(b.retire));
  const n = citations.length;
  if (n === 0 || citantsLus(segment, commande) === String(n)) return null;
  return (
    `this commit removes paths that tracked files still cite (${n} citation${n > 1 ? "s" : ""}):\n` +
    citations
      .slice(0, CITATIONS_MONTREES)
      .map(({ citant, ligne, retire }) => `${citant}:${ligne} → ${retire}\n`)
      .join("") +
    (n > CITATIONS_MONTREES ? `… and ${n - CITATIONS_MONTREES} more\n` : "") +
    `rewrite or remove these citations, or rerun with \`CITANTS_LUS=${n}\` as a prefix of the commit` +
    (profil.arbrePartage === true ? "." : "; or restore the file with `git restore --source=HEAD --staged --worktree -- <f>`.")
  );
};

const worktreeSansDemande = (_segment, commande, { humain }) => {
  const git = lireGit(commande);
  return git?.verbe === "worktree" && git.args[0] === "add" && !commande.affectations.includes("WORKTREE_DEMANDE")
    ? `no worktree without a request: work in this tree, where a commit names its paths. If ${humain} asks for it by name in this turn, prefix \`WORKTREE_DEMANDE=1\`.`
    : null;
};

const RACINES_DE_MERGE = "merg|fusionn";
const RACINES_DE_PUSH = "push|pouss|publi|PR(?![\\p{L}])";
const demandeDe = (racines) => new RegExp(`(?<![\\p{L}])(?:${racines})`, "iu");
const DEMANDE_DE_MERGE = demandeDe(RACINES_DE_MERGE);
const DEMANDE_DE_PUSH = demandeDe(RACINES_DE_PUSH);
const RACINES_DE_SUITE = "suite\\s+compl[eè]te|full\\s+suite";
const DEMANDE_DE_SUITE = demandeDe(RACINES_DE_SUITE);
const SUITE_RETIREE = new RegExp(
  `(?:(?<![\\p{L}])(?:ne|pas|plus|sans|jamais|arr[eê]t\\p{L}*|stop\\p{L}*|don['’]?t|not|never|no)(?![\\p{L}])|(?<![\\p{L}])n['’])[^.!?\\n]{0,40}?(?:${RACINES_DE_SUITE})`,
  "iu",
);
const suiteAccordee = (demandes) => {
  const derniere = demandes.findLast((texte) => DEMANDE_DE_SUITE.test(texte));
  return derniere !== undefined && !SUITE_RETIREE.test(derniere);
};
const rapportSansPush = (humain) =>
  `the report gives the local state (SHA and lead over upstream \`git rev-list --count @{u}..HEAD\` if there was a commit), and ${humain} approves`;
const sansSaDemande = (humain) => `the last message from ${humain} does not ask for it: ${rapportSansPush(humain)}.`;

const NIE = (racines) =>
  new RegExp(
    `(?<![\\p{L}])(?:n['’]?e?\\s+(?:\\S+\\s+){0,2}(?:${racines})\\p{L}*\\s+(?:pas|jamais|plus)|(?:pas|sans|jamais|inutile)(?:\\s+besoin)?\\s+(?:de\\s+|d['’])?(?:${racines})|(?:don['’]?t|do\\s+not|never|not|without|hold\\s+off(?:\\s+on)?|no(?:\\s+need\\s+to)?)\\s+(?:[\\p{L}'’-]+\\s+)?(?:(?:a|an|the|any|this|that)\\s+)?(?:${racines}))`,
    "iu",
  );
const PUSH_NIE = NIE(RACINES_DE_PUSH);
const MERGE_NIE = NIE(RACINES_DE_MERGE);

const valideParLHumain = (prefixe, motif, nie) => (commande, { demande }) => {
  if (!commande.affectations.includes(prefixe)) return false;
  return demande === undefined || (motif.test(demande) && !nie.test(demande));
};

const FUSION_CHOISIE = new RegExp(`^\\s*(?:(?:oui|yes|ok|go)[\\s,:]+)?(?:${RACINES_DE_MERGE})`, "iu");
const FUSION_REMISE = /plus tard|later|apr[eè]s|after/iu;
const numerosDe = (texte) => texte.match(/\d+/g) ?? [];

const fusionAcceptee = ({ valeurs, affectations }, reponses) => {
  const numero = /(?:^|\/pull\/)(\d+)$/.exec(valeurs[2] ?? "")?.[1];
  if (numero === undefined || !affectations.includes("MERGE_DEMANDE")) return false;
  return reponses.some(({ question, reponse }) => {
    const nommes = numerosDe(reponse);
    return FUSION_CHOISIE.test(reponse) && !FUSION_REMISE.test(reponse) && !MERGE_NIE.test(reponse) && (nommes.length > 0 ? nommes : numerosDe(question)).includes(numero);
  });
};

const fusion = (_segment, commande, contexte) => {
  if (commande.nom !== "gh" || commande.valeurs[0] !== "pr" || commande.valeurs[1] !== "merge") return null;
  if (commande.valeurs.includes("--admin")) return "`--admin` never: it bypasses the protected branch's ruleset. The merge goes through the required checks.";
  if (valideParLHumain("MERGE_DEMANDE", DEMANDE_DE_MERGE, MERGE_NIE)(commande, contexte) || fusionAcceptee(commande, contexte.reponses)) return null;
  const { humain } = contexte;
  const parQuestion = "Or ask through AskUserQuestion, with the PR number in the question and an option that starts with the merge itself (« Fusionner la PR 12 »), then `gh pr merge 12`.";
  return commande.affectations.includes("MERGE_DEMANDE")
    ? `merge refused, ${sansSaDemande(humain)} ${parQuestion}`
    : `a merge goes out only on an explicit request from ${humain}, in their last message: then prefix \`MERGE_DEMANDE=1\`, never \`--admin\`. ${parQuestion} Otherwise ${rapportSansPush(humain)}.`;
};

const brancheDe = (reference) => reference.replace(/^[^/]+\//, "");

const hookExecutable = (chemin) => {
  try {
    return statSync(chemin).isFile() && (statSync(chemin).mode & 0o111) !== 0;
  } catch {
    return false;
  }
};

export const lireEtatDuPush = (dossier, protegees) => {
  const lire = (...args) => {
    const passage = spawnSync("git", ["-C", dossier, ...args], { encoding: "utf8" });
    return passage.status === 0 ? passage.stdout.trim() : "";
  };
  const amont = lire("rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{u}");
  const defaut = lire("symbolic-ref", "--short", "-q", "refs/remotes/origin/HEAD");
  const hook = lire("rev-parse", "--path-format=absolute", "--git-path", "hooks/pre-push");
  return {
    courante: lire("symbolic-ref", "--short", "-q", "HEAD") || null,
    amont: amont ? brancheDe(amont) : null,
    protegees: [...new Set([...protegees, ...(defaut ? [brancheDe(defaut)] : [])])],
    prePush: hook !== "" && hookExecutable(hook),
  };
};

const PUSH_A_VALEUR = new Set(["-o", "--push-option", "--repo", "--receive-pack", "--exec"]);
const PUSH_DE_TOUT = new Set(["--all", "--mirror", "--tags", "--branches"]);

const destinationsDuPush = (args, { courante, amont }) => {
  const positionnels = [];
  for (let rang = 0; rang < args.length; rang += 1) {
    if (PUSH_DE_TOUT.has(args[rang])) return null;
    if (PUSH_A_VALEUR.has(args[rang])) rang += 1;
    else if (!args[rang].startsWith("-")) positionnels.push(args[rang]);
  }
  const refspecs = positionnels.slice(1);
  if (refspecs.length === 0) return [amont ?? courante];
  return refspecs.map((refspec) => {
    const nom = refspec.replace(/^\+/, "").split(":").pop().replace(/^refs\/heads\//, "");
    return nom === "HEAD" || nom === "" ? courante : nom;
  });
};

const testDuGestionnaire = ({ nom, valeurs }) =>
  ["npm", "yarn", "bun"].includes(nom) && (["test", "t"].includes(valeurs[0]) || (valeurs[0] === "run" && /^test(:|$)/.test(valeurs[1] ?? "")));

const suiteChaineeAuPush = ({ segments, avantUnPush, profil }) =>
  segments.some((segment) => {
    if (!avantUnPush.has(segment)) return false;
    const lue = lireCommande(segment.mots);
    return estUneSuite(lue, profil.scriptsCibles) || testDuGestionnaire(lue);
  });

const poussee = (_segment, commande, contexte) => {
  const git = lireGit(commande);
  if (git?.verbe !== "push") return null;
  const { humain } = contexte;
  const etat = contexte.etatDuPush(contexte.cwd);
  const destinations = destinationsDuPush(git.args, etat) ?? [null];
  const protegee = destinations.find((destination) => destination === null || etat.protegees.includes(destination));
  if (protegee !== undefined && !valideParLHumain("PUSH_DEMANDE", DEMANDE_DE_PUSH, PUSH_NIE)(commande, contexte))
    return commande.affectations.includes("PUSH_DEMANDE")
      ? `push refused, ${sansSaDemande(humain)}`
      : `${humain} pushes or approves the protected branches (${etat.protegees.join(", ")}): a push to ${protegee ?? "every branch, or a detached HEAD"} goes out only if their last message asks for it, then prefix \`PUSH_DEMANDE=1\`. ` +
          `A working branch is pushed freely once the full suite passes, and its PR opens freely. Otherwise ${rapportSansPush(humain)}.`;
  if (etat.prePush || suiteChaineeAuPush(contexte)) return null;
  return (
    "this repository has no pre-push hook: the full suite runs chained before the push, and the push only goes out if it is green: " +
    '`LOG=<scratchpad>/suite.log; <full suite> > "$LOG" 2>&1 && git push <remote> <branch>; echo "EXIT=$?"`.'
  );
};

const verificationParMake = ({ nom, valeurs }) =>
  nom === "make" && valeurs.some((cible) => /^(?:verifier|test|check|e2e|parcours)(?:[-:]|$)/.test(cible)) && !valeurs.some((mot) => mot.includes("="));

const MESURE_DES_SUITES = /^(?:\S*\/)?node\s(?:-(?!-check\s|c\s)\S*\s)*\S*init\/scripts\/vitesse\.mjs(?=\s|$)(?!\s--accelerations$)/;
const mesureDesSuites = ({ tete, args }, lire) => tete !== undefined && MESURE_DES_SUITES.test([tete, ...args].map(lire).join(" "));

const suiteSansVerrou = (_segment, commande, { verrouDesSuites, profil, etatDuPush, cwd, lire }) => {
  if (verrouDesSuites === null || commande.verrou === verrouDesSuites) return null;
  const parLeGestionnaire = testDuGestionnaire(commande) && commande.valeurs.length <= 2 && !profil.scriptsCibles.includes(commande.valeurs[1]);
  const lourde = estUneSuite(commande, profil.scriptsCibles) || parLeGestionnaire || verificationParMake(commande) || mesureDesSuites(commande, lire) || (lireGit(commande)?.verbe === "push" && etatDuPush(cwd).prePush);
  return lourde
    ? `one full suite at a time on this machine, whatever the project: prefix it with the lock, \`lockf -k ${verrouDesSuites} <suite, or git push when the pre-push plays it>\`. It waits for its turn; when the wait may exceed 600 s, run it in the background.`
    : null;
};

const DOCKER_A_VALEUR = new Set(["-t", "--time", "-s", "--signal"]);
const DOCKER_RUN_A_VALEUR = new Set([
  "-e", "--env", "--env-file", "-v", "--volume", "-p", "--publish", "--name", "--network", "--net", "-w", "--workdir",
  "--entrypoint", "-u", "--user", "--add-host", "--mount", "-l", "--label", "--platform", "--pull", "--cpus", "-m",
  "--memory", "-h", "--hostname", "--dns", "--restart", "--tmpfs", "--ulimit", "--cap-add", "--cap-drop", "--security-opt",
]);
const COMPOSE_A_VALEUR = new Set(["-p", "--project-name", "-f", "--file", "--env-file", "--profile", "--project-directory", "--ansi", "--progress", "--parallel"]);
const OBJETS_DOCKER = new Set(["container", "image", "volume", "system", "builder", "network"]);
const VERBES_QUI_CIBLENT = new Set(["stop", "kill", "rm", "restart", "pause"]);

const lireDocker = (commande) => {
  if (commande.nom !== "docker") return null;
  const [premier = "", ...reste] = commande.valeurs;
  if (OBJETS_DOCKER.has(premier)) return { objet: premier, verbe: reste[0] ?? "", args: reste.slice(1) };
  if (premier === "rmi") return { objet: "image", verbe: "rm", args: reste };
  return { objet: "container", verbe: premier, args: reste };
};

const lireCompose = (commande) => {
  const valeurs =
    commande.nom === "docker-compose" ? commande.valeurs : commande.nom === "docker" && commande.valeurs[0] === "compose" ? commande.valeurs.slice(1) : null;
  if (valeurs === null) return null;
  let rang = 0;
  while (rang < valeurs.length && valeurs[rang].startsWith("-")) rang += COMPOSE_A_VALEUR.has(valeurs[rang]) ? 2 : 1;
  return { verbe: valeurs[rang] ?? "", args: valeurs.slice(rang + 1) };
};

const vmPartagee = (prefixe) =>
  "the Docker VM is shared between the machine's projects: no volume is removed or pruned by hand (`volume rm`, `volume prune`, `system prune`, `compose down -v`), " +
  (prefixe ? `and only the \`${prefixe}*\` containers and images are touched, by name. ` : "") +
  "For space: `docker builder prune -f`, then `docker image prune -f` without `-a`.";

const docker = (_segment, commande, { profil, imagesDeLaCi }) => {
  const prefixe = profil.docker?.prefixe;
  const compose = lireCompose(commande);
  if (compose?.verbe === "down" && compose.args.some((arg) => ["-v", "--volumes"].includes(arg))) return vmPartagee(prefixe);
  const lue = lireDocker(commande);
  if (lue === null) return null;
  const { objet, verbe, args } = lue;
  if (objet === "volume" && ["rm", "prune"].includes(verbe)) return vmPartagee(prefixe);
  if (verbe === "prune" && (["system", "container"].includes(objet) || args.some((arg) => ["-a", "--all"].includes(arg)))) return vmPartagee(prefixe);
  if (prefixe === undefined) return null;
  const duDepot = (nom) => nom.toLowerCase().includes(prefixe);
  if (["container", "image"].includes(objet) && VERBES_QUI_CIBLENT.has(verbe) && positionnels(args, DOCKER_A_VALEUR).some((cible) => !duDepot(cible)))
    return vmPartagee(prefixe);
  if (objet !== "container" || verbe !== "run") return null;
  const [image = ""] = positionnels(args, DOCKER_RUN_A_VALEUR);
  return duDepot(image) || imagesDeLaCi().includes(image)
    ? null
    : `everything goes through the repository's compose files (${profil.docker.compose}): a third-party image started by hand once targeted the live site, and a Postgres outside compose once skewed a batch.`;
};

const LECTEURS = new Set(["cat", "head", "tail", "less", "more", "bat", "nl", "strings", "xxd", "od", "base64", "hexdump", "tac"]);
const FICHIER_SECRET = /(^|\/)(\.env(\.[\w.-]+)?|secrets\/[^/]+)$/;
const CONFIG_SANS_VALEURS = new Set(["-q", "--quiet", "--services", "--volumes", "--profiles", "--images", "--networks", "--hash"]);
const SORTIE_REDIRIGEE = /(^|[\s1])>(?!&)/;

const secretAffiche = (segment, commande) => {
  if (LECTEURS.has(commande.nom) && commande.valeurs.some((valeur) => FICHIER_SECRET.test(valeur) && !valeur.endsWith(".example")))
    return "never a secret in the output (a token once ended up printed): read one named non-secret key with an anchored `grep`, or the key names alone with `cut -d= -f1`.";
  const compose = lireCompose(commande);
  return compose?.verbe === "config" && !compose.args.some((arg) => CONFIG_SANS_VALEURS.has(arg)) && !SORTIE_REDIRIGEE.test(masquer(segment.texte))
    ? "never a secret in the output: `docker compose config` prints the interpolated values. The names alone go through `config --services` or `config -q`; the full rendering goes to a scratchpad file, `config > <scratchpad>/compose.yml`, which is not displayed."
    : null;
};

const environnementDeLaBase = (_segment, commande, { profil }) => {
  if (!profil.baseParSession) return null;
  if (["source", "."].includes(commande.nom) && /(^|\/)\.env/.test(commande.valeurs[0] ?? ""))
    return "never source a `.env`: it loads every secret and overrides the session's settings, such as `NODE_ENV`. Pass the session database by its `POSTGRES_*` components, as a prefix of the command.";
  return commande.nom === "" && commande.affectations.some((nom) => /^(POSTGRES_\w+|DATABASE_URL|NODE_ENV)$/.test(nom))
    ? "the shell does not export a lone assignment: the next command targets the default database. `export POSTGRES_DB=… POSTGRES_SHADOW_DB=…;`, or the assignment as a prefix of the command."
    : null;
};

const migrationsHorsIndex = (_segment, commande, { profil, nonSuivies }) => {
  if (!profil.migrations?.scripts.includes(lirePnpm(commande)?.script)) return null;
  const horsIndex = nonSuivies();
  return horsIndex.length === 0
    ? null
    : `the tier counts the migrations with \`git ls-files\` on the index copy: ${horsIndex.join(", ")}, untracked, would turn it red for the wrong reason. \`git add\` first.`;
};

const OUTILS_DE_PASSAGE = new Set(["vitest", "jest", "playwright", "lhci", "stryker"]);
const PASSAGES = [/vitest(\.mjs)?\s+run\b/, /\/jest(-cli)?\/bin\/jest\.js|\.bin\/jest\b/, /playwright.*\stest\b/, /\blhci\s+autorun\b/, /\bstryker\b/];

const lanceDesTests = (commande) => {
  const pnpm = lirePnpm(commande);
  if (pnpm !== null && /^(test|e2e|docker:tier|lhci)/.test(pnpm.script)) return true;
  return OUTILS_DE_PASSAGE.has(outilEffectif(commande).outil) || lanceUnHookGit(commande) || lireGit(commande)?.verbe === "push";
};

const passageConcurrent = (_segment, commande, { profil, racine, processus }) => {
  if (!profil.passagesExclusifs || !lanceDesTests(commande)) return null;
  const enCours = processus().filter(
    (ligne) => (ligne.includes(racine) && PASSAGES.some((motif) => motif.test(ligne))) || ligne.includes(profil.passagesExclusifs),
  );
  if (enCours.length === 0) return null;
  const pids = enCours.map((ligne) => ligne.split(/\s+/)[0]).join(", ");
  return (
    `another test run of this repository is already running (pid ${pids}): two runs share coverage/.tmp, the test database and the Docker VM, ` +
    "and one skews the other (the pre-push of a `git push` is one). Wait for its end notification; if it is orphaned, read it with `ps -p <pid> -o command=` then `kill <pid>`."
  );
};

const REGLES_DU_SEGMENT = [
  grepGitEtendu,
  verdictDerriereUnPipe,
  verdictParXargs,
  mutation,
  suiteEntiere,
  binaireEtranger,
  contournementDesHooks,
  ecritureGitMuette,
  tuerieParMotif,
  worktreeSansDemande,
  depotIllisible,
  gesteGit,
  citationsDuRetrait,
  fusion,
  poussee,
  docker,
  secretAffiche,
  environnementDeLaBase,
  migrationsHorsIndex,
  passageConcurrent,
  suiteSansVerrou,
];

const EDITION =
  "file modification through the shell: edit with Read, Edit and Write, because a replacement that matches nothing succeeds silently. " +
  "A bulk transformation over dozens of files is a script written with Write, announced, that counts its replacements.";

const editeSurPlace = ({ nom, valeurs }) =>
  (nom === "sed" && valeurs.some((valeur) => /^-[a-zA-Z]*i/.test(valeur) || valeur.startsWith("--in-place"))) ||
  (nom === "perl" && valeurs.some((valeur) => /^-[a-zA-Z]*i/.test(valeur))) ||
  (["awk", "gawk"].includes(nom) && valeurs.includes("inplace"));

const CORPS_DE_HEREDOC = /<<-?[ \t]*(['"]?)([A-Za-z_]\w*)\1([^\n]*)\n([\s\S]*?)\n[ \t]*\2(?=\n|$|\))/g;

const sansCorpsDeHeredoc = (commande) => commande.replace(CORPS_DE_HEREDOC, "<<$1$2$1$3");

const INTERPRETES = new Set(["python", "python3", "node", "bash", "sh", "zsh", "perl", "ruby", "deno", "bun", "tsx", "ts-node"]);
const INTERPRETES_LISIBLES = new Set(["python", "python3", "node"]);
const EFFETS_D_UN_SCRIPT = [
  /(?<!std(?:out|err)\.)\bwrite\w*|\bcreateWriteStream\b|\bappendFile|\bextract(?:all)?\(|\bdump\(|\bfile=|\bsave\w*\(|\bto_(?:csv|excel|json|parquet)\b|\bscreenshot\b/,
  /\bopen\([^\n]*["'][rbt]*[wax+][rbt+]*["']/,
  /\b(?:unlink|rmdir|rmtree|rm|cp|mkdir|rename|copyFile|truncate|touch|chmod|chown|symlink|link)(?:Sync|_to)?\(|\bos\.(?:remove|replace|rename|makedirs|system|popen|exec|spawn|kill)|\bfrom\s+os\s+import\b|\bPath\([^\n]*\)\.replace\(|\bprocess\.kill\b|\bshutil\b/,
  /\bsubprocess\b|\bchild_process\b|\bspawn\w*\(|(?<!\.)\b(?:exec\w*|eval|compile)\(|\b__import__\b|\bimportlib\b|\bgetattr\b|\bctypes\b/,
  /\b(?:requests|urllib|httpx?|https|socket|axios|psycopg\w*|sqlite3|pg)\b(?!:)|\bfetch\(|\.(?:post|put|patch|delete|connect|execute)\(/,
];

const heredocsDe = (brute, masque) => {
  let retire = 0;
  const heredocs = [...brute.matchAll(CORPS_DE_HEREDOC)].map((trouve) => {
    const [tout, guillemet, , , texte] = trouve;
    const position = trouve.index - retire;
    retire += tout.length - sansCorpsDeHeredoc(tout).length;
    return { position, texte, cite: guillemet !== "" };
  });
  const ouverts = masque.match(/(?<!<)<<(?!<)/g) ?? [];
  return heredocs.length === ouverts.length && heredocs.every(({ position }) => masque.startsWith("<<", position)) ? heredocs : null;
};

const heredocEnLecture = (heredocs, interpretes) =>
  interpretes.every((nom) => INTERPRETES_LISIBLES.has(nom)) &&
  heredocs.every(({ cite, texte }) => cite && !EFFETS_D_UN_SCRIPT.some((effet) => effet.test(texte)));

const ecritsParCat = (commande, segments, dossiers, heredocs, redirections) =>
  heredocs.flatMap(({ position, texte, cite }) => {
    const rangs = rangsAu(segments, position);
    const [rang] = rangs;
    const lue = lireCommande(segments[rang].mots);
    const cibles = redirections.filter((redirection) => rangsAu(segments, redirection.position).includes(rang));
    if (lue.nom !== "cat" || lue.args.length > 0 || cibles.length !== 1) return [];
    const fichiers = rangs.flatMap((ici) => dossiers[ici].lieux).map((lieu) => deplacer(lieu, cibles[0].cible));
    return fichiers.every((fichier) => fichier !== null && dansLeRepertoireTemporaire(fichier)) ? [{ rang, fichiers: fichiers.map(cheminReel), texte, cite }] : [];
  });

const SHELLS = new Set(["bash", "sh", "zsh", "dash", "ksh"]);
const SOURCEURS = new Set(["source", "."]);
const SHEBANG_LISIBLE = /^#!\s*\S*\/(?:env\s+(?:-\S+\s+)*)?(?:python3?|node)\b/;
const OPTIONS_DE_PYTHON = /^(?:-[BEIOsuvx]+ )*$/;
const OPTIONS_SURES = new Map([["python", OPTIONS_DE_PYTHON], ["python3", OPTIONS_DE_PYTHON], ["node", /^(?:--(?:no-warnings|test) )*$/]]);

const lancementsDe = (commande, masque, segments, dossiers, heredocs) => {
  const ecrits = ecritsParCat(commande, segments, dossiers, heredocs, redirectionsDe(commande, masque));
  const lire = lecteurDesMots(commande, masque);
  const lances = segments.map(({ mots }, rang) => {
    const { tete, args } = lireCommande(mots);
    const chemins = [...(tete === undefined ? [] : [tete]), ...args].map(lire);
    const reels = (chemin) => dossiers[rang].lieux.map((lieu) => deplacer(lieu, chemin)).map((fichier) => (fichier === null ? null : cheminReel(fichier)));
    return { rang, nom: nomNu(chemins[0] ?? ""), chemin: chemins[0] ?? "", args: chemins.slice(1), reels };
  });
  const designe = ({ reels }, chemin, { fichiers }) => {
    const lus = reels(chemin);
    return fichiers.some((fichier) => lus.includes(fichier) || (lus.includes(null) && basename(fichier) === basename(chemin)));
  };
  const lanceUnEcrit = (lance) => {
    const options = OPTIONS_SURES.get(lance.nom);
    const script = lance.args.find((arg, rang) => !arg.startsWith("-") && options?.test(lance.args.slice(0, rang).map((avant) => `${avant} `).join("")));
    return script !== undefined && lance.reels(script).every((fichier) => ecrits.some((ecrit) => ecrit.rang < lance.rang && ecrit.fichiers.includes(fichier)));
  };
  return {
    tousEcritsPuisLances:
      ecrits.length === heredocs.length &&
      ecrits.every(({ cite }) => cite) &&
      lances.every((lance) => !(INTERPRETES.has(lance.nom) || SHELLS.has(lance.nom)) || lanceUnEcrit(lance)),
    unShellLanceUnEcrit: lances.some((lance) =>
      ecrits.some((ecrit) =>
        SHELLS.has(lance.nom) || SOURCEURS.has(lance.nom)
          ? lance.args.some((arg) => designe(lance, arg, ecrit))
          : lance.chemin.includes("/") && !SHEBANG_LISIBLE.test(ecrit.texte) && designe(lance, lance.chemin, ecrit),
      ),
    ),
  };
};

const redirectionDesPieces = (commande, { masque, corps }, ou, decalage = 0) =>
  corps.reduce(
    (trouvee, { debut, fin }) => trouvee ?? redirectionDesPieces(commande.slice(debut, fin), lireLaCommande(commande.slice(debut, fin)), ou, decalage + debut),
    redirectionHorsTemporaire(commande, masque, ou, decalage),
  );

const refusGlobal = (commande, lecture, segments, ou) => {
  if (lecture.ambigu !== null) return lecture.ambigu;
  const heredoc = segments.some((segment) => /(^|[^<])<<(?!<)/.test(masquer(segment.texte)));
  const interpretes = segments.map((segment) => lireCommande(segment.mots).nom).filter((nom) => INTERPRETES.has(nom));
  const nourri = interpretes.length > 0 && !ou.lancements?.tousEcritsPuisLances && !(ou.heredocs !== null && heredocEnLecture(ou.heredocs, interpretes));
  if (heredoc && (nourri || ou.lancements?.unShellLanceUnEcrit))
    return (
      `heredoc feeding an interpreter. ${EDITION} A quoted heredoc (\`<<'E'\`) passes when \`cat\` writes it to the scratchpad and python or node, the only interpreters of the call, run that file by its path ` +
      "(`cat > <scratchpad>/x.py <<'E'`, then `python3 <scratchpad>/x.py`), or when python or node only reads with it: no write, no process, no network. A shell script written in one call runs in the next."
    );
  if (segments.some((segment) => editeSurPlace(lireCommande(segment.mots)))) return EDITION;
  if (ou.profil.baseParSession && /DATABASE_URL=["']?postgres(ql)?:\/\//.test(commande))
    return "never a typed database URL: the session database goes by its explicit `POSTGRES_*` components.";
  const cible = redirectionDesPieces(commande, lecture, ou);
  return cible === null
    ? null
    : `redirection to \`${cible}\`, outside the temporary directory: a write goes through Write; a log goes to the scratchpad (\`LOG=<scratchpad>/x.log; … > "$LOG" 2>&1\`).`;
};

const longueParNature = (commande) => {
  const git = lireGit(commande);
  if (git !== null) return ["push", "commit"].includes(git.verbe);
  const [premier = "", second] = commande.valeurs;
  if (commande.nom === "gitnexus") return premier === "analyze";
  if (commande.nom === "node") return premier.includes("gitnexus") && second === "analyze";
  if (commande.nom === "bash") return premier.endsWith("e2e-navigateur.sh");
  return lirePnpm(commande)?.script === "e2e";
};

const arrierePlanInutile = (segments) =>
  segments.some((segment) => longueParNature(lireCommande(segment.mots)))
    ? null
    : "`run_in_background` only serves commands beyond the 600 s ceiling: `git push`, `git commit` (and the full suite before it), `gitnexus analyze`, the browser e2e stack. " +
      "A targeted command fits in the foreground, and nothing waits with `sleep`.";

const lireProcessus = () =>
  (spawnSync("ps", ["-axo", "pid=,command="], { encoding: "utf8" }).stdout ?? "")
    .split("\n")
    .map((ligne) => ligne.trim())
    .filter((ligne) => ligne !== "");

const lireNonSuivies = (racine, dossier) =>
  (spawnSync("git", ["-C", racine, "ls-files", "-o", "--exclude-standard", "--", dossier], { encoding: "utf8" }).stdout ?? "")
    .split("\n")
    .filter((ligne) => ligne !== "");

const lireImagesDeLaCi = (racine) => {
  try {
    return [...readFileSync(join(racine, ".github/workflows/ci.yml"), "utf8").matchAll(/^\s*container:\s*["']?([^\s"']+)/gm)].map((trouve) => trouve[1]);
  } catch {
    return [];
  }
};

export const refusDuShell = (
  brute,
  {
    racine,
    cwd = racine,
    profil = PROFIL_GENERIQUE,
    depotDe: depotDuDossier = depotDe,
    arrierePlan = false,
    processus = lireProcessus,
    nonSuivies = () => lireNonSuivies(racine, profil.migrations?.dossier),
    imagesDeLaCi = () => lireImagesDeLaCi(racine),
    demandes,
    demande = demandes === undefined ? undefined : demandes.at(-1) ?? "",
    reponses = [],
    verrouDesSuites = null,
    humain = HUMAIN_PAR_DEFAUT,
    branchesProtegees = BRANCHES_PROTEGEES,
    etatDuPush = (dossier) => lireEtatDuPush(dossier, branchesProtegees),
  },
) => {
  const commande = sansCorpsDeHeredoc(brute);
  const lecture = lireLaCommande(commande);
  const segments = avecLesAppels(segmentsDe(commande, lecture));
  const ici = dossierDeLaCommande(commande, cwd);
  const dossiers = dossiersDesSegments(segments, cwd);
  const heredocs = heredocsDe(brute, lecture.masque);
  const lancements = heredocs === null ? null : lancementsDe(commande, lecture.masque, segments, dossiers, heredocs);
  const global =
    refusGlobal(commande, lecture, segments, { racine, profil, heredocs, lancements, lieuxAu: lieuxDes(segments, dossiers) }) ??
    (arrierePlan && profil.arrierePlanBorne ? arrierePlanInutile(segments) : null);
  if (global) return global;
  const contexte = {
    racine,
    cwd: ici,
    profil,
    processus,
    nonSuivies,
    imagesDeLaCi,
    demande,
    demandes,
    reponses,
    verrouDesSuites,
    humain,
    segments,
    dossiers,
    codeGarde: segmentsAuCodeGarde(segments),
    avantUnCommit: segmentsAvant(segments, "commit"),
    avantUnPush: segmentsAvant(segments, "push"),
    etatDuPush,
    lire: lecteurDesMots(commande, lecture.masque),
  };
  for (const [rang, segment] of segments.entries()) {
    const lue = lireCommande(segment.mots);
    for (const ici of [dossiers[rang].ici, ...dossiers[rang].autres]) {
      const local = contexteDuSegment(lue, { ...dossiers[rang], ici }, contexte, depotDuDossier);
      for (const regle of REGLES_DU_SEGMENT) {
        const refus = regle(segment, lue, local);
        if (refus) return refus;
      }
    }
  }
  return null;
};

const ECRIVAINS = new Set(["rm", "rmdir", "unlink", "mv", "cp", "touch", "mkdir", "tee", "ln", "chmod", "chown", "truncate", "dd", "install", "patch"]);
const GIT_EN_LECTURE = new Set(["status", "diff", "log", "show", "grep", "ls-files", "ls-tree", "blame", "rev-parse", "cat-file", "merge-base", "describe", "shortlog"]);
const GESTIONNAIRES = new Set(["pnpm", "npm", "yarn", "bun"]);
const GESTION_QUI_ECRIT = new Set(["install", "i", "add", "remove", "rm", "uninstall", "un", "update", "up", "upgrade", "link", "unlink", "prune", "import", "patch", "patch-commit", "dedupe", "rebuild", "ci"]);
const DRAPEAUX_QUI_ECRIVENT = new Set(["--fix", "--write", "--apply", "-u", "--update", "--updateSnapshot", "--update-snapshots"]);

const ecritureDuSegment = (lue) => {
  const git = lireGit(lue);
  if (git !== null) return GIT_EN_LECTURE.has(git.verbe) ? null : `git ${git.verbe}`;
  if (ECRIVAINS.has(lue.nom) || editeSurPlace(lue)) return lue.nom;
  const verbe = lue.nom === "pnpm" ? lirePnpm(lue).script : lue.valeurs.find((valeur) => !valeur.startsWith("-"));
  if (GESTIONNAIRES.has(lue.nom) && GESTION_QUI_ECRIT.has(verbe)) return `${lue.nom} ${verbe}`;
  return lue.valeurs.find((valeur) => DRAPEAUX_QUI_ECRIVENT.has(valeur)) ?? null;
};

export const dossierDeLaCommande = (commande, cwd) => {
  const premier = segmentsDe(commande).find((segment) => !segment.horsChaine && lireCommande(segment.mots).nom !== "set");
  const lue = premier === undefined ? null : lireCommande(premier.mots);
  return lue?.nom === "cd" ? (cibleDuCd(lue.valeurs, cwd) ?? cwd) : cwd;
};

export const ecritureDuShell = (commande, cwd = process.cwd()) => {
  const lecture = lireLaCommande(commande);
  if (/(^|[^<])<<(?!<)/.test(lecture.masque)) return "heredoc";
  const deplies = avecLesAppels(segmentsDe(commande, lecture));
  const cible = redirectionDesPieces(commande, lecture, { lieuxAu: lieuxDes(deplies, dossiersDesSegments(deplies, cwd)), racine: null });
  if (cible !== null) return `redirection to ${cible}`;
  for (const segment of segmentsDe(commande, lecture)) {
    const ecriture = ecritureDuSegment(lireCommande(segment.mots));
    if (ecriture !== null) return ecriture;
  }
  return null;
};

const VERROU_DES_SUITES = "/tmp/counterproof.suites.lock";

function juger() {
  try {
    const entree = JSON.parse(readFileSync(0, "utf8"));
    if (entree.tool_name !== "Bash") return;
    const commande = String(entree.tool_input?.command ?? "");
    const cwd = entree.cwd ?? process.env.CLAUDE_PROJECT_DIR ?? process.cwd();
    const { racine, profil } = depotDe(dossierDeLaCommande(commande, cwd));
    const { humain, branchesProtegees } = reglagesDe();
    const refus = refusDuShell(commande, {
      racine,
      cwd,
      profil,
      arrierePlan: entree.tool_input?.run_in_background === true,
      demandes: demandesDeLaSession(transcriptionDe(entree)),
      reponses: reponsesDepuisLaDemande(transcriptionDe(entree)),
      verrouDesSuites: existsSync("/usr/bin/lockf") ? VERROU_DES_SUITES : null,
      humain,
      branchesProtegees,
    });
    if (refus === null) return;
    process.stderr.write(`[garde-du-shell] refused: ${refus}\n`);
    process.exitCode = 2;
  } catch (panne) {
    process.stderr.write(`[garde-du-shell] failure, command let through: ${panne}\n`);
  }
}

if (lanceDirectement(import.meta.url)) {
  juger();
}
