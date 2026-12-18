import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { test } from "node:test";
import { setTimeout as patienter } from "node:timers/promises";
import { fileURLToPath } from "node:url";

import { indexEnRetard, rafraichirLIndex, verrouDe } from "./graphe.mjs";

process.env.TMPDIR = mkdtempSync(join(tmpdir(), "graphe-tmp-"));

const SCRIPT = fileURLToPath(new URL("./graphe.mjs", import.meta.url));

const git = (racine, ...args) => spawnSync("git", ["-C", racine, ...args], { encoding: "utf8" }).stdout.trim();

const depot = () => {
  const racine = join(realpathSync(mkdtempSync(join(tmpdir(), "graphe-"))), "compta");
  mkdirSync(racine);
  git(racine, "init", "-q");
  git(racine, "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "--allow-empty", "-m", "un");
  return racine;
};

const indexer = (racine, commit = git(racine, "rev-parse", "HEAD")) => {
  mkdirSync(join(racine, ".gitnexus"), { recursive: true });
  writeFileSync(join(racine, ".gitnexus", "meta.json"), JSON.stringify({ lastCommit: commit }));
};

const fauxGitnexus = (corpsDeLAnalyse = "") => {
  const outils = mkdtempSync(join(tmpdir(), "graphe-outils-"));
  const appels = join(outils, "appels.log");
  writeFileSync(
    join(outils, "gitnexus"),
    [
      "#!/bin/sh",
      'if [ "$1" = "cypher" ]; then',
      '  [ -f .illisible ] && exit 1',
      '  printf \'{"markdown":"| vides |\\\\n| --- |\\\\n| %s |","row_count":1}\' "$(cat .vides 2>/dev/null || echo 0)"',
      "  exit 0",
      "fi",
      `echo "$PWD $*" >> "${appels}"`,
      'if [ "$1" = "analyze" ]; then',
      corpsDeLAnalyse,
      '  mkdir -p .gitnexus && printf \'{"lastCommit":"%s"}\' "$(git rev-parse HEAD)" > .gitnexus/meta.json',
      "fi",
      "",
    ].join("\n"),
  );
  chmodSync(join(outils, "gitnexus"), 0o755);
  return { env: { ...process.env, PATH: `${outils}${delimiter}${process.env.PATH}` }, appels: () => (existsSync(appels) ? readFileSync(appels, "utf8").trim().split("\n") : []) };
};

const attendreLaFin = async (racine) => {
  for (let essai = 0; essai < 200 && existsSync(verrouDe(racine)); essai++) await patienter(50);
  assert.equal(existsSync(verrouDe(racine)), false, "le rafraichissement ne s'est pas termine");
};

const COMMITER = '  [ -f .passe ] || { touch .passe; git -c user.name=t -c user.email=t@t commit -q --allow-empty -m pendant; }';
const COMMITER_TOUJOURS = "  git -c user.name=t -c user.email=t@t commit -q --allow-empty -m pendant";

test("un index absent n'est pas en retard, un index au commit de HEAD non plus, un autre commit si", () => {
  const racine = depot();
  assert.equal(indexEnRetard(racine), false);
  indexer(racine);
  assert.equal(indexEnRetard(racine), false);
  indexer(racine, "1111111aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa");
  assert.equal(indexEnRetard(racine), true);
});

test("le rafraichissement lance en arriere-plan analyze --index-only a la racine, sans recalculer les embeddings, puis libere le verrou", async () => {
  const racine = depot();
  indexer(racine, "1111111aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa");
  const faux = fauxGitnexus();
  const lancement = rafraichirLIndex(racine, faux.env);
  assert.equal(lancement.etat, "lance");
  await attendreLaFin(racine);
  assert.deepEqual(faux.appels(), [`${racine} analyze --index-only --drop-embeddings`]);
  assert.equal(indexEnRetard(racine), false);
  assert.ok(existsSync(lancement.journal), lancement.journal);
});

test("un rafraichissement en cours n'en lance pas un second", async () => {
  const racine = depot();
  indexer(racine, "1111111aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa");
  const faux = fauxGitnexus("  sleep 1");
  assert.equal(rafraichirLIndex(racine, faux.env).etat, "lance");
  const second = rafraichirLIndex(racine, faux.env);
  assert.equal(second.etat, "en-cours");
  await attendreLaFin(racine);
  assert.equal(faux.appels().length, 1);
});

test("un verrou laisse par un processus mort ne bloque pas le rafraichissement", async () => {
  const racine = depot();
  indexer(racine, "1111111aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa");
  mkdirSync(join(verrouDe(racine), ".."), { recursive: true });
  writeFileSync(verrouDe(racine), "999999");
  const faux = fauxGitnexus();
  assert.equal(rafraichirLIndex(racine, faux.env).etat, "lance");
  await attendreLaFin(racine);
  assert.equal(faux.appels().length, 1);
});

test("un commit arrive pendant l'analyse relance une passe, jusqu'a trois au plus", async () => {
  const racine = depot();
  indexer(racine, "1111111aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa");
  const unCommit = fauxGitnexus(COMMITER);
  rafraichirLIndex(racine, unCommit.env);
  await attendreLaFin(racine);
  assert.equal(unCommit.appels().length, 2);
  assert.equal(indexEnRetard(racine), false);

  const autre = depot();
  indexer(autre, "1111111aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa");
  const sansFin = fauxGitnexus(COMMITER_TOUJOURS);
  rafraichirLIndex(autre, sansFin.env);
  await attendreLaFin(autre);
  assert.equal(sansFin.appels().length, 3);
});

const rafraichir = async (racine, faux) => {
  indexer(racine, "1111111aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa");
  const { journal } = rafraichirLIndex(racine, faux.env);
  await attendreLaFin(racine);
  return readFileSync(journal, "utf8").trim().split("\n");
};

test("un index dont des fichiers ont perdu leur chemin se reconstruit une fois avec --force, et le journal le dit", async () => {
  const racine = depot();
  writeFileSync(join(racine, ".vides"), "7631");
  const faux = fauxGitnexus('  case "$*" in *--force*) echo 0 > .vides ;; esac');
  const journal = await rafraichir(racine, faux);
  assert.deepEqual(faux.appels(), [`${racine} analyze --index-only --drop-embeddings`, `${racine} analyze --index-only --drop-embeddings --force`]);
  assert.ok(journal.includes("[counterproof] 7631 files without a path in the graph: rebuilt with --force"), journal.join("\n"));
  assert.equal(journal.at(-1), "[counterproof] EXIT=0");
});

test("un index encore vide apres --force ne se relance pas et ne finit jamais sur EXIT=0", async () => {
  const racine = depot();
  writeFileSync(join(racine, ".vides"), "12");
  const faux = fauxGitnexus();
  const journal = await rafraichir(racine, faux);
  assert.equal(faux.appels().length, 2);
  assert.equal(journal.at(-1), "[counterproof] EXIT=corrupt, 12 files without a path in the graph");
});

test("un graphe que cypher ne lit pas ne se reconstruit pas, et le journal dit qu'il n'est pas verifie", async () => {
  const racine = depot();
  writeFileSync(join(racine, ".illisible"), "");
  const faux = fauxGitnexus();
  const journal = await rafraichir(racine, faux);
  assert.equal(faux.appels().length, 1);
  assert.equal(journal.at(-1), "[counterproof] EXIT=unverified, cypher did not read the graph");
});

const crochet = (entree, env = process.env) => spawnSync(process.execPath, [SCRIPT], { input: JSON.stringify(entree), encoding: "utf8", env });

test("apres une commande du shell, un HEAD passe devant l'index lance le rafraichissement et le dit a l'agent", async () => {
  const racine = depot();
  indexer(racine, "1111111aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa");
  const faux = fauxGitnexus();
  const sortie = crochet({ hook_event_name: "PostToolUse", tool_name: "Bash", cwd: racine, tool_input: { command: "git commit -m x" } }, faux.env);
  assert.equal(sortie.status, 0);
  const contexte = JSON.parse(sortie.stdout).hookSpecificOutput;
  assert.equal(contexte.hookEventName, "PostToolUse");
  assert.match(contexte.additionalContext, /GitNexus: HEAD moved past the index; refresh launched in the background \(journal .+\.log\)/);
  await attendreLaFin(racine);
  assert.equal(faux.appels().length, 1);
});

test("apres une commande du shell, un index a jour ne lance rien et ne dit rien", () => {
  const racine = depot();
  indexer(racine);
  const faux = fauxGitnexus();
  const sortie = crochet({ hook_event_name: "PostToolUse", tool_name: "Bash", cwd: racine, tool_input: { command: "ls" } }, faux.env);
  assert.deepEqual({ code: sortie.status, sortie: sortie.stdout }, { code: 0, sortie: "" });
  assert.deepEqual(faux.appels(), []);
});

test("apres une commande du shell, un rafraichissement deja annonce et toujours en cours ne se repete pas", async () => {
  const racine = depot();
  indexer(racine, "1111111aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa");
  const faux = fauxGitnexus("  sleep 1");
  assert.equal(rafraichirLIndex(racine, faux.env).etat, "lance");
  const sortie = crochet({ hook_event_name: "PostToolUse", tool_name: "Bash", cwd: racine, tool_input: { command: "ls" } }, faux.env);
  assert.deepEqual({ code: sortie.status, sortie: sortie.stdout }, { code: 0, sortie: "" });
  await attendreLaFin(racine);
  assert.equal(faux.appels().length, 1);
});

test("le plugin branche le graphe avant et apres chaque commande du shell", async () => {
  const { hooks } = JSON.parse(readFileSync(fileURLToPath(new URL("./hooks.json", import.meta.url)), "utf8"));
  const racine = depot();
  indexer(racine, "1111111aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa");
  const faux = fauxGitnexus();
  const jouer = (evenement, command) =>
    hooks[evenement]
      .filter(({ matcher }) => matcher.split("|").includes("Bash"))
      .flatMap(({ hooks: commandes }) => commandes)
      .map(({ command: ligne }) =>
        spawnSync("sh", ["-c", ligne], {
          input: JSON.stringify({ hook_event_name: evenement, tool_name: "Bash", cwd: racine, tool_input: { command } }),
          encoding: "utf8",
          env: { ...faux.env, CLAUDE_PLUGIN_ROOT: fileURLToPath(new URL("..", import.meta.url)) },
        }).stdout,
      )
      .join("\n");
  assert.match(jouer("PreToolUse", "git grep -n -w partsAuPourcentDeMainOeuvre"), /`context` on partsAuPourcentDeMainOeuvre/);
  assert.match(jouer("PostToolUse", "git commit -m x"), /HEAD moved past the index/);
  await attendreLaFin(racine);
});

const rappel = (racine, command) => {
  const sortie = crochet({ hook_event_name: "PreToolUse", tool_name: "Bash", cwd: racine, tool_input: { command } });
  assert.equal(sortie.status, 0);
  return sortie.stdout === "" ? undefined : JSON.parse(sortie.stdout).hookSpecificOutput;
};

test("un git grep par mot sur un identifiant rappelle context du graphe, sans refuser la commande", () => {
  const racine = depot();
  indexer(racine);
  const simple = rappel(racine, "git grep -n -w partsAuPourcentDeMainOeuvre -- apps | head -20");
  assert.equal(simple.hookEventName, "PreToolUse");
  assert.equal(simple.permissionDecision, undefined);
  assert.match(simple.additionalContext, /`context` on partsAuPourcentDeMainOeuvre gives callers, callees and processes in one call/);
  assert.match(rappel(racine, 'cd apps && git grep -nw -E "corrigerLesPieces|AUCUNE_DECISION"').additionalContext, /on corrigerLesPieces, AUCUNE_DECISION gives/);
  assert.match(rappel(racine, "git grep --word-regexp -e ValiderLImportUseCase").additionalContext, /on ValiderLImportUseCase gives/);
});

test("un texte litteral, un mot sans forme d'identifiant, une autre commande ou un depot sans index ne rappellent rien", () => {
  const racine = depot();
  indexer(racine);
  assert.equal(rappel(racine, 'git grep -n -F "ancien message" -- apps'), undefined);
  assert.equal(rappel(racine, "git grep -n -w marge"), undefined);
  assert.equal(rappel(racine, 'git grep -n -w -E "taux.*Marque"'), undefined);
  assert.equal(rappel(racine, "rg -w partsAuPourcentDeMainOeuvre"), undefined);
  assert.equal(rappel(racine, "git log -n 3 -- partsAuPourcentDeMainOeuvre"), undefined);
  assert.equal(rappel(depot(), "git grep -n -w partsAuPourcentDeMainOeuvre"), undefined);
});
