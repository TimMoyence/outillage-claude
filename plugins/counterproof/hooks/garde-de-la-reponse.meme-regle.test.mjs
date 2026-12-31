import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const SCRIPT = fileURLToPath(new URL("./garde-de-la-reponse.mjs", import.meta.url));
const RELANCE_DES_COMMANDES = /rerun each command: only the copies you name may remain/;

const tourQuiEcrit = (base, tour) => {
  const racine = realpathSync(mkdtempSync(join(tmpdir(), "meme-regle-")));
  const ecrire = (fichiers) =>
    Object.entries(fichiers).forEach(([chemin, contenu]) => {
      mkdirSync(dirname(join(racine, chemin)), { recursive: true });
      writeFileSync(join(racine, chemin), contenu);
    });
  spawnSync("git", ["init", "-q", racine]);
  ecrire(base);
  spawnSync("git", ["-C", racine, "add", "-A"]);
  spawnSync("git", ["-C", racine, "-c", "user.name=t", "-c", "user.email=t@exemple.invalid", "commit", "-q", "-m", "base"]);
  ecrire(tour);
  const transcription = join(tmpdir(), `meme-regle-${randomUUID()}.jsonl`);
  const evenements = [
    { type: "user", message: { content: "corrige" } },
    ...Object.keys(tour).map((chemin) => ({ type: "assistant", message: { content: [{ type: "tool_use", name: "Edit", input: { file_path: join(racine, chemin) } }] } })),
  ];
  writeFileSync(transcription, evenements.map((evenement) => JSON.stringify(evenement)).join("\n"));
  const session = `test-${randomUUID()}`;
  return (message, relance = false) =>
    spawnSync(process.execPath, [SCRIPT], {
      input: JSON.stringify({ session_id: session, cwd: racine, transcript_path: transcription, last_assistant_message: message, stop_hook_active: relance }),
      encoding: "utf8",
      env: { ...process.env, CLAUDE_PROJECT_DIR: racine },
    });
};

test("PRA-1 · une copie ne fusionne que si elle porte la même règle", () => {
  const finir = tourQuiEcrit(
    { "package.json": JSON.stringify({ scripts: { "dup:ast": "node dup.mjs" } }), "dup.mjs": 'process.stdout.write("src/a.ts ~ src/b.ts\\n");\nprocess.exitCode = 1;\n' },
    { "src/a.ts": "console.log(2);\n" },
  );
  const refus = finir("Le lot est vert : 4 tests passent.");
  assert.equal(refus.status, 2, refus.stderr);
  assert.match(refus.stderr, /src\/a\.ts ~ src\/b\.ts/);
  assert.match(refus.stderr, /merge the copies that carry the same rule/);
  assert.match(refus.stderr, /copies that carry different rules stay apart: name the rule of each in the closing message/);
  assert.match(refus.stderr, /when in doubt, the copy stays, except for money, rights and personal data: ask through AskUserQuestion/);
  assert.match(refus.stderr, RELANCE_DES_COMMANDES);
  assert.doesNotMatch(refus.stderr, /absorb the copy|until EXIT=0/);
  const relance = finir("Les deux copies restent : `src/a.ts` porte la remise, `src/b.ts` porte la taxe.", true);
  assert.equal(relance.status, 0, relance.stderr);
});

test("PRA-1 · un export sans lecteur se supprime, sous la même phrase", () => {
  const refus = tourQuiEcrit({ "src/main.ts": "console.log(1);\n" }, { "src/taux.ts": "export const tauxDeMarge = (marge: number, ca: number) => marge / ca;\n" })(
    "Taux ajouté : 3 tests passent.",
  );
  assert.equal(refus.status, 2, refus.stderr);
  assert.match(refus.stderr, /tauxDeMarge {2}src\/taux\.ts:1 {2}no reader/);
  assert.match(refus.stderr, /delete what has no reader/);
  assert.match(refus.stderr, RELANCE_DES_COMMANDES);
});
