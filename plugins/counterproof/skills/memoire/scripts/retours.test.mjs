import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, utimesSync, writeFileSync } from "node:fs";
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
