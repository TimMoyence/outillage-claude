import assert from "node:assert/strict";
import { mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import { refusDuLivre } from "./garde-de-la-reponse.mjs";

const LIVRE = "## Delivered — heures\n\n- **Pause** — retirée.";

const session = (contenu) => {
  const racine = realpathSync(mkdtempSync(join(tmpdir(), "panne-")));
  const tasklist = join(racine, "pause.tasklist.json");
  const transcription = join(racine, "session.jsonl");
  writeFileSync(tasklist, contenu);
  const geste = { type: "tool_use", name: "Write", input: { file_path: tasklist } };
  writeFileSync(transcription, [{ type: "user", message: { content: "livre" } }, { type: "assistant", message: { content: [geste] } }].map((ligne) => JSON.stringify(ligne)).join("\n"));
  return { racine, tasklist, transcription };
};

test("VIT-3 · une task list que le juge ne sait pas lire ne porte aucun LIVRÉ", () => {
  const lot = { lot: "pause", mode: "bug", objectif: "x", cas: [], fichiers: "heures.mjs" };
  for (const contenu of [JSON.stringify({ objectif: "x", fini_quand: "y", lots: [lot] }), "{ illisible", "null"]) {
    const { racine, tasklist, transcription } = session(contenu);
    const refus = refusDuLivre(LIVRE, racine, transcription);
    assert.match(refus ?? "", /Delivered refused.*the judge cannot read it/, contenu);
    assert.ok(refus.includes(tasklist));
  }
});
