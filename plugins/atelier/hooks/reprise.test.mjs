import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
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
  assert.equal(contexteDeReprise(racine, "compta", "Tim"), "Tim est l'humain qui décide du produit et valide push, PR et merge.");
  assert.equal(contexteDeReprise(racine, null, "Tim"), "Tim est l'humain qui décide du produit et valide push, PR et merge.");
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
  assert.match(contexte, /compta-pause\.tasklist\.json · lot pause \(bug\) · boucle · prochaine step S2 rouge : un refus nomme sa cause/);
  assert.match(contexte, /compta-export\.tasklist\.json · lot export \(feature\) · cadrage : contrat à valider puis à critiquer/);
  assert.match(contexte, /compta-panne\.tasklist\.json · lot panne \(bug\) · cadrage : contrat à valider puis à critiquer/);
  assert.match(contexte, /compta-fini\.tasklist\.json · lot fini \(refactor\) · passe finale/);
  assert.match(contexte, /une réponse sur l'une d'elles la nomme par son chemin/);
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
  assert.match(contexteDeReprise(racine, "compta", "Tim"), /\.lots\/pause\.tasklist\.json · lot pause \(refactor\) · boucle · prochaine step S1 todo : m/);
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
  assert.equal(existsSync(join(donnees, "atelier.json")), true);
  const { hookSpecificOutput } = JSON.parse(sortie.stdout);
  assert.equal(hookSpecificOutput.hookEventName, "SessionStart");
  assert.match(hookSpecificOutput.additionalContext, /prochaine step S1 todo : m/);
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

test("un depot indexe a jour fait passer toute recherche de code par le graphe, repo nomme", () => {
  const { racine } = depot();
  statut({ status: "up-to-date", index: { commit: HEAD }, current: { commit: HEAD } });
  const contexte = contexteDeReprise(racine, "compta", "Tim");
  assert.match(contexte, /^Tim est l'humain qui décide/);
  assert.match(contexte, /Graphe GitNexus du dépôt à jour\./);
  assert.ok(contexte.includes(`repo="${racine}"`), contexte);
  assert.match(contexte, /query .* context .* impact .* detect_changes/);
  assert.doesNotMatch(contexte, /analyze/);
});

test("un index au commit de HEAD dont l'arbre de travail a derive est en retard", () => {
  const { racine } = depot();
  statut({ status: "stale", index: { commit: HEAD }, current: { commit: HEAD }, contentDrift: { status: "drifted", counts: { changed: 3, added: 1, deleted: 0 } } });
  const contexte = contexteDeReprise(racine, "compta", "Tim");
  assert.match(contexte, /en retard \(indexé à 2222222, HEAD 2222222, 4 fichiers modifiés depuis l'index\)/);
  assert.match(contexte, /`gitnexus analyze --index-only --embeddings 0` part en arrière-plan avant la première recherche/);
});

test("un index en retard sur HEAD se rafraichit en arriere-plan avant la premiere recherche", () => {
  const { racine } = depot();
  statut({ status: "stale", index: { commit: INDEXE }, current: { commit: HEAD }, contentDrift: { status: "not-checked" } });
  const contexte = contexteDeReprise(racine, "compta", "Tim");
  assert.match(contexte, /en retard \(indexé à 1111111, HEAD 2222222\) : `gitnexus analyze --index-only --embeddings 0` part en arrière-plan avant la première recherche/);
  assert.doesNotMatch(contexte, /fichiers modifiés/);
});

test("une derive que GitNexus n'a pas comptee ne s'affiche pas comme un compte", () => {
  const { racine } = depot();
  statut({ status: "stale", index: { commit: HEAD }, current: { commit: HEAD }, contentDrift: { status: "current" } });
  const contexte = contexteDeReprise(racine, "compta", "Tim");
  assert.match(contexte, /en retard \(indexé à 2222222, HEAD 2222222\) : /);
  assert.doesNotMatch(contexte, /fichiers modifiés/);
});

test("sans index, ou sans statut lisible, aucune ligne de graphe n'est affirmee", () => {
  const { racine } = depot();
  for (const contenu of [{ error: "not-indexed" }, "pas du json", ""]) {
    statut(contenu);
    assert.equal(contexteDeReprise(racine, "compta", "Tim"), "Tim est l'humain qui décide du produit et valide push, PR et merge.");
  }
  statut({ error: "not-indexed" });
});

test("hors de tout depot, le hook nomme seulement la personne des reglages", () => {
  const ailleurs = mkdtempSync(join(tmpdir(), "reprise-ailleurs-"));
  const donnees = join(ailleurs, "donnees");
  mkdirSync(donnees);
  writeFileSync(join(donnees, "atelier.json"), JSON.stringify({ humain: "Élodie", profils: {} }));
  const sortie = spawnSync(process.execPath, [SCRIPT], {
    input: JSON.stringify({ source: "startup", cwd: ailleurs }),
    encoding: "utf8",
    env: { ...process.env, CLAUDE_PLUGIN_DATA: donnees },
  });
  assert.equal(sortie.status, 0);
  assert.equal(JSON.parse(sortie.stdout).hookSpecificOutput.additionalContext, "Élodie est l'humain qui décide du produit et valide push, PR et merge.");
});
