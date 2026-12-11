import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const RETOURS = join(dirname(fileURLToPath(import.meta.url)), "retours.mjs");

const utilisateur = (contenu, extra = {}) => JSON.stringify({ type: "user", timestamp: "2026-12-01T10:00:00Z", message: { role: "user", content: contenu }, ...extra });
const refus = (texte) => utilisateur([{ type: "tool_result", tool_use_id: "t1", is_error: true, content: texte }]);

function poste() {
  const home = realpathSync(mkdtempSync(join(tmpdir(), "retours-")));
  const projet = join(home, ".claude", "projects", "-Users-tim-compta");
  mkdirSync(projet, { recursive: true });
  writeFileSync(
    join(projet, "s1.jsonl"),
    [
      utilisateur("Ajoute le filtre par mois."),
      utilisateur("Non, tu n'as rien vérifié : le chiffre vient du journal, pas de la base."),
      utilisateur("This session is being continued from a previous conversation. Non, jamais."),
      utilisateur([{ type: "text", text: "[Request interrupted by user]" }]),
      utilisateur("Stop. <pasted_content id=\"a\">non jamais faux</pasted_content> fais la passation."),
      utilisateur("Pourquoi tu relances encore la suite ?", { isSidechain: true }),
      refus("PreToolUse:Bash hook error: [garde-du-shell] refused: heredoc feeding an interpreter. Use `Write`."),
      refus("PreToolUse:Bash hook error: [garde-du-shell] refused: heredoc feeding an interpreter. Use `Edit`."),
    ].join("\n"),
  );
  return { home, transcript: join(projet, "s1.jsonl") };
}

const lancer = (home, ...args) => {
  const sortie = spawnSync(process.execPath, [RETOURS, ...args], { env: { ...process.env, HOME: home }, encoding: "utf8" });
  return { code: sortie.status, texte: sortie.stdout + sortie.stderr };
};

test("les corrections tapées par l'humain sortent, sans résumé de compaction ni sous-agent ni texte collé", () => {
  const { home } = poste();
  const { code, texte } = lancer(home);
  assert.equal(code, 0, texte);
  assert.match(texte, /tu n'as rien vérifié : le chiffre vient du journal/);
  assert.match(texte, /Stop\. … fais la passation/);
  assert.doesNotMatch(texte, /Ajoute le filtre/);
  assert.doesNotMatch(texte, /session is being continued/);
  assert.doesNotMatch(texte, /relances encore/);
  assert.match(texte, /-Users-tim-compta: 3 messages, 2 corrections, 1 interruptions, 2 refusals/);
});

test("les refus d'une garde se regroupent par forme, sans le détail entre accents graves", () => {
  const { home } = poste();
  const { texte } = lancer(home);
  assert.match(texte, /2 × \[garde-du-shell\] refused: heredoc feeding an interpreter\. Use `…`\./);
});

test("les fins de tour refusées par un hook Stop comptent comme des refus, groupées par forme", () => {
  const { home, transcript } = poste();
  const retour = (texte) =>
    utilisateur(`Stop hook feedback:\n[command hook 1]: ${texte}\n\nThis hook comes from the counterproof@outillage plugin.`, { isMeta: true });
  appendFileSync(
    transcript,
    `\n${[
      retour("[garde-de-la-reponse] Under livrer, a turn that wrote code closes on the skill's report. Keep looping until then."),
      retour("[garde-de-la-reponse] Under livrer, a turn that wrote code closes on the skill's report. Keep looping until then."),
      retour('[garde-de-la-reponse] end of turn refused: an offer or a wait ("J\'attends"). A question to Tim is ASKED.'),
    ].join("\n")}`,
  );
  const { texte } = lancer(home);
  assert.match(texte, /-Users-tim-compta: 3 messages, 2 corrections, 1 interruptions, 5 refusals/);
  assert.match(texte, /2 × \[garde-de-la-reponse\] Under livrer, a turn that wrote code closes on the skill's report/);
  assert.match(texte, /1 × \[garde-de-la-reponse\] end of turn refused: an offer or a wait/);
});

test("--marquer date la revue, et la suivante ne relit que les transcripts écrits depuis", () => {
  const { home, transcript } = poste();
  const passe = new Date("2026-11-01T00:00:00Z");
  utimesSync(transcript, passe, passe);
  assert.equal(lancer(home, "--marquer").code, 0);
  const marque = join(home, ".claude", "memory", ".revue-des-retours");
  assert.ok(existsSync(marque));
  assert.match(readFileSync(marque, "utf8"), /^\d{4}-\d{2}-\d{2}T/);
  const { texte } = lancer(home);
  assert.match(texte, /No transcript written since/);
});

const outil = (id, name, input) => JSON.stringify({ type: "assistant", message: { role: "assistant", content: [{ type: "tool_use", id, name, input }] } });

test("la revue mesure par projet le graphe GitNexus contre le git grep par mot, et les sessions qui le consultent avant d'editer", () => {
  const { home } = poste();
  const projet = join(home, ".claude", "projects", "-Users-tim-compta");
  writeFileSync(
    join(projet, "s2.jsonl"),
    [
      outil("a", "mcp__plugin_counterproof_gitnexus__context", { name: "tauxDeMarque" }),
      outil("a", "mcp__plugin_counterproof_gitnexus__context", { name: "tauxDeMarque" }),
      outil("b", "Bash", { command: "node .gitnexus/run.cjs impact tauxDeMarque -r compta 2>/dev/null" }),
      outil("c", "Bash", { command: "node .gitnexus/run.cjs analyze --index-only" }),
      outil("d", "Edit", { file_path: "/r/src/marge.ts" }),
      outil("e", "Bash", { command: "git grep -n -w partsAuPourcent" }),
    ].join("\n"),
  );
  writeFileSync(
    join(projet, "s3.jsonl"),
    [
      outil("f", "Bash", { command: 'git grep -n -w -E "corrigerLesPieces|AUCUNE_DECISION"' }),
      outil("g", "Write", { file_path: "/r/src/piece.ts" }),
      outil("h", "mcp__gitnexus__query", { query: "pieces" }),
    ].join("\n"),
  );
  writeFileSync(join(projet, "s4.jsonl"), outil("i", "Edit", { file_path: "/r/docs/notes.md" }));
  const { texte } = lancer(home);
  assert.match(texte, /## GitNexus graph against word search by git grep/);
  assert.match(texte, /- -Users-tim-compta: 3 graph searches, 2 git grep word searches on an identifier, 1\/2 sessions consulted the graph before their first code edit/);
});
