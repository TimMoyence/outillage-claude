import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { contexteDeReprise } from "./reprise.mjs";

const SCRIPT = fileURLToPath(new URL("./reprise.mjs", import.meta.url));

const FAUX = mkdtempSync(join(tmpdir(), "reprise-gitnexus-"));
const STATUT = join(FAUX, "statut.json");
writeFileSync(join(FAUX, "gitnexus"), `#!/bin/sh\n[ "$1 $2" = "status --json" ] && cat "${STATUT}"\n`);
chmodSync(join(FAUX, "gitnexus"), 0o755);
process.env.PATH = `${FAUX}${delimiter}${process.env.PATH}`;
const statut = (contenu) => writeFileSync(STATUT, typeof contenu === "string" ? contenu : JSON.stringify(contenu));
statut({ error: "not-indexed" });

const depot = () => {
  const parent = realpathSync(mkdtempSync(join(tmpdir(), "reprise-")));
  const racine = join(parent, "compta");
  mkdirSync(racine);
  spawnSync("git", ["init", "-q", racine]);
  return { parent, racine };
};

const tasklist = (parent, slug, lot) => writeFileSync(join(parent, `compta-${slug}.tasklist.json`), JSON.stringify(lot));

test("sans task list du depot, seule la personne qui decide est nommee", () => {
  const { racine } = depot();
  assert.equal(contexteDeReprise(racine, "compta", "Tim"), "Tim is the human who decides the product and approves push, PR and merge.");
  assert.equal(contexteDeReprise(racine, null, "Tim"), "Tim is the human who decides the product and approves push, PR and merge.");
});

test("chaque task list du depot se reinjecte avec sa phase et sa prochaine step", () => {
  const { parent, racine } = depot();
  tasklist(parent, "pause", {
    lot: "pause",
    mode: "bug",
    contrat: { valide: "Tim : « ok »", critique: { status: "CLEAR" } },
    steps: [
      { id: "S1", must: "la pause se déduit", etat: "vert" },
      { id: "S2", must: "un refus nomme sa cause", etat: "rouge" },
    ],
  });
  tasklist(parent, "export", { lot: "export", mode: "feature", contrat: { valide: null }, steps: [] });
  tasklist(parent, "fini", { lot: "fini", mode: "refactor", steps: [{ id: "S1", etat: "vert" }] });
  tasklist(parent, "panne", { lot: "panne", mode: "bug", contrat: { valide: "Tim : « ok »" }, steps: [{ id: "S1", etat: "todo" }] });
  writeFileSync(join(parent, "autre-depot-x.tasklist.json"), JSON.stringify({ lot: "x", steps: [] }));
  const contexte = contexteDeReprise(racine, "compta");
  assert.match(contexte, /compta-pause\.tasklist\.json · lot pause \(bug\) · loop · next step S2 rouge: un refus nomme sa cause/);
  assert.match(contexte, /compta-export\.tasklist\.json · lot export \(feature\) · scoping: contract to validate then to criticise/);
  assert.match(contexte, /compta-panne\.tasklist\.json · lot panne \(bug\) · scoping: contract to validate then to criticise/);
  assert.match(contexte, /compta-fini\.tasklist\.json · lot fini \(refactor\) · final pass/);
  assert.match(contexte, /an answer about one of them names it by its path/);
  assert.doesNotMatch(contexte, /autre-depot/);
});

test("les task lists d'un depot voisin au nom plus long ne se melangent pas", () => {
  const { parent, racine } = depot();
  mkdirSync(join(parent, "compta-admin"));
  tasklist(parent, "pause", { lot: "pause", mode: "bug", steps: [{ id: "S1", must: "m", etat: "todo" }] });
  writeFileSync(join(parent, "compta-admin-export.tasklist.json"), JSON.stringify({ lot: "export", mode: "bug", steps: [] }));
  const contexte = contexteDeReprise(racine, "compta", "Tim");
  assert.match(contexte, /lot pause/);
  assert.doesNotMatch(contexte, /compta-admin-export/);
});

test("le champ depot de la task list tranche quand le nom de fichier est ambigu", () => {
  const { parent, racine } = depot();
  mkdirSync(join(parent, "compta-v2"));
  writeFileSync(join(parent, "compta-v2-export.tasklist.json"), JSON.stringify({ lot: "v2-export", depot: "compta", mode: "bug", steps: [] }));
  writeFileSync(join(parent, "compta-v2-import.tasklist.json"), JSON.stringify({ lot: "import", depot: "compta-v2", mode: "bug", steps: [] }));
  const contexte = contexteDeReprise(racine, "compta", "Tim");
  assert.match(contexte, /lot v2-export/);
  assert.doesNotMatch(contexte, /lot import/);
});

test("le dossier de task lists que nomme .claude/livrer.md se lit aussi", () => {
  const { racine } = depot();
  mkdirSync(join(racine, ".claude"));
  mkdirSync(join(racine, ".lots"));
  writeFileSync(join(racine, ".claude", "livrer.md"), "# livrer\n\n- Task list : dans `./.lots/` à la racine du dépôt.\n- Commande ciblée : `node --test <fichier>`.\n");
  writeFileSync(join(racine, ".lots", "pause.tasklist.json"), JSON.stringify({ lot: "pause", mode: "refactor", steps: [{ id: "S1", must: "m", etat: "todo" }] }));
  assert.match(contexteDeReprise(racine, "compta", "Tim"), /\.lots\/pause\.tasklist\.json · lot pause \(refactor\) · loop · next step S1 todo: m/);
});

test("le hook cree les reglages a la premiere conversation et reinjecte par additionalContext", () => {
  const { parent, racine } = depot();
  tasklist(parent, "pause", { lot: "pause", mode: "refactor", steps: [{ id: "S1", must: "m", etat: "todo" }] });
  const donnees = join(parent, "donnees");
  const sortie = spawnSync(process.execPath, [SCRIPT], {
    input: JSON.stringify({ source: "compact", cwd: racine }),
    encoding: "utf8",
    env: { ...process.env, CLAUDE_PLUGIN_DATA: donnees },
  });
  assert.equal(sortie.status, 0, sortie.stderr);
  assert.equal(existsSync(join(donnees, "counterproof.json")), true);
  const { hookSpecificOutput } = JSON.parse(sortie.stdout);
  assert.equal(hookSpecificOutput.hookEventName, "SessionStart");
  assert.match(hookSpecificOutput.additionalContext, /next step S1 todo: m/);
});

test("chaque session recoit les regles du plugin au nom de l'humain des reglages, sans celles qu'il desactive", () => {
  const { parent, racine } = depot();
  const donnees = join(parent, "donnees");
  mkdirSync(donnees);
  writeFileSync(join(donnees, "counterproof.json"), JSON.stringify({ humain: "Élodie", profils: {}, reglesDesactivees: [5] }));
  const sortie = spawnSync(process.execPath, [SCRIPT], { input: JSON.stringify({ source: "startup", cwd: racine }), encoding: "utf8", env: { ...process.env, CLAUDE_PLUGIN_DATA: donnees } });
  const contexte = JSON.parse(sortie.stdout).hookSpecificOutput.additionalContext;
  assert.match(contexte, /^1\. \*\*The code is the evidence\.\*\*/m);
  assert.match(contexte, /the push waits for Élodie/);
  assert.match(contexte, /^10\. \*\*A hook refusal names the form that passes\.\*\*/m);
  assert.doesNotMatch(contexte, /The best commit deletes|\{human\}/);
});

test("un depot sans profil versionne se voit proposer /counterproof:init, un depot qui en a un non", () => {
  const { parent, racine } = depot();
  const donnees = join(parent, "donnees");
  mkdirSync(donnees);
  const contexte = () =>
    JSON.parse(spawnSync(process.execPath, [SCRIPT], { input: JSON.stringify({ source: "startup", cwd: racine }), encoding: "utf8", env: { ...process.env, CLAUDE_PLUGIN_DATA: donnees } }).stdout)
      .hookSpecificOutput.additionalContext;
  assert.match(contexte(), /\nThis repository has no counterproof profile yet \(`\.claude\/counterproof\.json`\): `\/counterproof:init` detects its commands and writes it\.$/);
  mkdirSync(join(racine, ".claude"));
  writeFileSync(join(racine, ".claude", "counterproof.json"), JSON.stringify({ profil: {} }));
  assert.doesNotMatch(contexte(), /counterproof:init/);
});

test("apres une compaction, la step en cours des task lists tenues dans la session revient en entier, sans son etat d'avant", () => {
  const { parent, racine } = depot();
  const chemin = join(parent, "compta-pause.tasklist.json");
  tasklist(parent, "pause", {
    lot: "pause",
    mode: "refactor",
    steps: [{ id: "S1", must: "m", etat: "rouge", tests: ["test/pause.test.mjs"], prod: ["src/pause.mjs"], avant: { "src/pause.mjs": "blob:abc" } }],
  });
  tasklist(parent, "autre", { lot: "autre", mode: "bug", steps: [{ id: "S9", must: "n", etat: "todo", tests: ["test/autre.test.mjs"] }] });
  const transcription = join(parent, "session.jsonl");
  writeFileSync(
    transcription,
    `${JSON.stringify({ type: "assistant", message: { content: [{ type: "tool_use", name: "Bash", input: { command: `node /x/etat-du-lot.mjs ${chemin} --geler S1` } }] } })}\n`,
  );
  const reprendre = (source) =>
    JSON.parse(
      spawnSync(process.execPath, [SCRIPT], {
        input: JSON.stringify({ source, cwd: racine, transcript_path: transcription }),
        encoding: "utf8",
        env: { ...process.env, CLAUDE_PLUGIN_DATA: join(parent, "donnees") },
      }).stdout,
    ).hookSpecificOutput.additionalContext;
  const apres = reprendre("compact");
  assert.match(apres, /"tests": \[\s*"test\/pause\.test\.mjs"\s*\]/);
  assert.match(apres, /"prod": \[\s*"src\/pause\.mjs"\s*\]/);
  assert.doesNotMatch(apres, /blob:abc|test\/autre\.test\.mjs/);
  assert.doesNotMatch(reprendre("startup"), /"tests"/);
});

const INDEXE = "1111111aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const HEAD = "2222222bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";

const rafraichissement = (etat) => {
  const appels = [];
  return { appels, rafraichir: (racine) => (appels.push(racine), { etat, journal: "/journaux/compta.log" }) };
};

test("un depot indexe a jour fait passer toute recherche de code par le graphe, repo nomme, sans rien rafraichir", () => {
  const { racine } = depot();
  statut({ status: "up-to-date", index: { commit: HEAD }, current: { commit: HEAD } });
  const { appels, rafraichir } = rafraichissement("lance");
  const contexte = contexteDeReprise(racine, "compta", "Tim", rafraichir);
  assert.match(contexte, /^Tim is the human who decides/);
  assert.match(contexte, /GitNexus graph of the repository up to date\./);
  assert.ok(contexte.includes(`repo="${racine}"`), contexte);
  assert.match(contexte, /query .* context .* impact .* detect_changes/);
  assert.ok(
    contexte.includes(
      "ToolSearch `select:mcp__plugin_counterproof_gitnexus__query,mcp__plugin_counterproof_gitnexus__context,mcp__plugin_counterproof_gitnexus__impact,mcp__plugin_counterproof_gitnexus__detect_changes`",
    ),
    contexte,
  );
  assert.doesNotMatch(contexte, /refresh/);
  assert.deepEqual(appels, []);
});

test("un index au commit de HEAD dont l'arbre de travail a derive est en retard et se rafraichit", () => {
  const { racine } = depot();
  statut({ status: "stale", index: { commit: HEAD }, current: { commit: HEAD }, contentDrift: { status: "drifted", counts: { changed: 3, added: 1, deleted: 0 } } });
  const { appels, rafraichir } = rafraichissement("lance");
  const contexte = contexteDeReprise(racine, "compta", "Tim", rafraichir);
  assert.match(contexte, /behind \(indexed at 2222222, HEAD 2222222, 4 files modified since the index\)/);
  assert.match(contexte, /refresh launched in the background \(journal \/journaux\/compta\.log\)/);
  assert.deepEqual(appels, [racine]);
});

test("un index en retard sur HEAD lance son rafraichissement des l'ouverture, et un rafraichissement en cours se dit tel", () => {
  const { racine } = depot();
  statut({ status: "stale", index: { commit: INDEXE }, current: { commit: HEAD }, contentDrift: { status: "not-checked" } });
  const lance = contexteDeReprise(racine, "compta", "Tim", rafraichissement("lance").rafraichir);
  assert.match(lance, /behind \(indexed at 1111111, HEAD 2222222\): refresh launched in the background \(journal \/journaux\/compta\.log\); until it ends, a graph verdict on recent symbols is confirmed by grep\./);
  assert.doesNotMatch(lance, /files modified/);
  const enCours = contexteDeReprise(racine, "compta", "Tim", rafraichissement("en-cours").rafraichir);
  assert.match(enCours, /behind \(indexed at 1111111, HEAD 2222222\): refresh already running \(journal \/journaux\/compta\.log\)/);
});

test("une derive que GitNexus n'a pas comptee ne s'affiche pas comme un compte", () => {
  const { racine } = depot();
  statut({ status: "stale", index: { commit: HEAD }, current: { commit: HEAD }, contentDrift: { status: "current" } });
  const contexte = contexteDeReprise(racine, "compta", "Tim", rafraichissement("lance").rafraichir);
  assert.match(contexte, /behind \(indexed at 2222222, HEAD 2222222\): /);
  assert.doesNotMatch(contexte, /files modified/);
});

test("sans index, ou sans statut lisible, aucune ligne de graphe n'est affirmee", () => {
  const { racine } = depot();
  for (const contenu of [{ error: "not-indexed" }, "pas du json", ""]) {
    statut(contenu);
    assert.equal(contexteDeReprise(racine, "compta", "Tim"), "Tim is the human who decides the product and approves push, PR and merge.");
  }
  statut({ error: "not-indexed" });
});

test("les regles donnent d'avance les formes du shell que la garde refuse le plus souvent, avec celle qui passe", () => {
  const { parent, racine } = depot();
  const sortie = spawnSync(process.execPath, [SCRIPT], { input: JSON.stringify({ source: "startup", cwd: racine }), encoding: "utf8", env: { ...process.env, CLAUDE_PLUGIN_DATA: join(parent, "donnees") } });
  const contexte = JSON.parse(sortie.stdout).hookSpecificOutput.additionalContext;
  assert.match(contexte, /verdict: `<command> > "\$LOG" 2>&1; echo "EXIT=\$\?"`/);
  assert.match(contexte, /heredoc or `sed -i` that writes a file: Write or Edit/);
  assert.match(contexte, /`git add -A`, `git add \.`, `git commit -a`: name the files/);
  assert.match(contexte, /full suite: only before a commit, chained to it/);
  assert.match(contexte, /`run_in_background`: only beyond 600 s/);
  assert.match(contexte, /redirection: into the scratchpad/);
});

const posteAvecCarnets = (fichiers) => {
  const { parent, racine } = depot();
  const home = join(parent, "home");
  const projet = join(home, ".claude", "projects", racine.replace(/[^A-Za-z0-9]/g, "-"));
  mkdirSync(projet, { recursive: true });
  for (const [chemin, texte] of Object.entries(fichiers)) {
    const complet = join(home, chemin.replace("<projet>", projet.slice(home.length + 1)));
    mkdirSync(dirname(complet), { recursive: true });
    writeFileSync(complet, texte);
  }
  const lancer = () =>
    JSON.parse(
      spawnSync(process.execPath, [SCRIPT], {
        input: JSON.stringify({ source: "startup", cwd: racine, transcript_path: join(projet, "s.jsonl") }),
        encoding: "utf8",
        env: { ...process.env, HOME: home, CLAUDE_PLUGIN_DATA: join(parent, "donnees") },
      }).stdout,
    );
  return { home, lancer };
};

const note = (nom) => `---\nname: ${nom}\ndescription: "d"\ntype: feedback\n---\n\n- fait.\n`;
const ilYA = (jours) => `${new Date(Date.now() - jours * 86_400_000).toISOString()}\n`;

test("un carnet en defaut se signale a l'agent avec la commande qui le detaille", () => {
  const { lancer } = posteAvecCarnets({
    "<projet>/memory/MEMORY.md": "→ [a](a.md)\n",
    "<projet>/memory/a.md": note("a"),
    "<projet>/memory/orpheline.md": note("orpheline"),
  });
  const contexte = lancer().hookSpecificOutput.additionalContext;
  assert.match(contexte, /Memory: 1 issue in the notebooks of this session \(`node .*verifier\.mjs`/);
  assert.match(contexte, /counterproof:memoire/);
});

test("des carnets propres ne disent rien", () => {
  const { lancer } = posteAvecCarnets({ "<projet>/memory/MEMORY.md": "→ [a](a.md)\n", "<projet>/memory/a.md": note("a") });
  const sortie = lancer();
  assert.doesNotMatch(sortie.hookSpecificOutput.additionalContext, /Memory:/);
  assert.equal(sortie.systemMessage, undefined);
});

test("une revue des retours vieille de plus de sept jours se rappelle a l'humain, pas avant", () => {
  const ancienne = posteAvecCarnets({ ".claude/memory/MEMORY.md": "", ".claude/memory/.revue-des-retours": ilYA(10) });
  assert.match(ancienne.lancer().systemMessage, /Transcript review due \(last: \d{4}-\d{2}-\d{2}\): `node .*retours\.mjs`/);
  const jamais = posteAvecCarnets({ ".claude/memory/MEMORY.md": "" });
  assert.match(jamais.lancer().systemMessage, /Transcript review due \(last: never\)/);
  const recente = posteAvecCarnets({ ".claude/memory/MEMORY.md": "", ".claude/memory/.revue-des-retours": ilYA(2) });
  assert.equal(recente.lancer().systemMessage, undefined);
  const sansCarnetGlobal = posteAvecCarnets({});
  assert.equal(sansCarnetGlobal.lancer().systemMessage, undefined);
});

test("hors de tout depot, le hook nomme seulement la personne des reglages", () => {
  const ailleurs = mkdtempSync(join(tmpdir(), "reprise-ailleurs-"));
  const donnees = join(ailleurs, "donnees");
  mkdirSync(donnees);
  writeFileSync(join(donnees, "counterproof.json"), JSON.stringify({ humain: "Élodie", profils: {} }));
  const sortie = spawnSync(process.execPath, [SCRIPT], {
    input: JSON.stringify({ source: "startup", cwd: ailleurs }),
    encoding: "utf8",
    env: { ...process.env, CLAUDE_PLUGIN_DATA: donnees },
  });
  assert.equal(sortie.status, 0);
  const contexte = JSON.parse(sortie.stdout).hookSpecificOutput.additionalContext;
  assert.match(contexte, /\nÉlodie is the human who decides the product and approves push, PR and merge\.$/);
  assert.doesNotMatch(contexte, /GitNexus graph|Open livrer task lists/);
});
