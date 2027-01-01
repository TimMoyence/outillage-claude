import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const SCRIPT = fileURLToPath(new URL("./usage.mjs", import.meta.url));
const RACINE = "/travail/depot";
const annonce = (type, ...addedNames) => ({ cwd: RACINE, type: "attachment", attachment: { type, addedNames } });
const appel = (name, cwd = RACINE) => ({ cwd, type: "assistant", message: { content: [{ type: "tool_use", id: "t", name, input: {} }] } });

const usage = (session, agent = []) => {
  const maison = mkdtempSync(join(tmpdir(), "noms-"));
  const dossier = join(maison, ".claude", "projects", "-travail-depot");
  for (const [chemin, lignes] of [[join(dossier, "s.jsonl"), session], [join(dossier, "s", "subagents", "agent-a.jsonl"), agent]]) {
    mkdirSync(dirname(chemin), { recursive: true });
    writeFileSync(chemin, lignes.map((ligne) => JSON.stringify(ligne)).join("\n"));
  }
  return spawnSync(process.execPath, [SCRIPT, RACINE], { encoding: "utf8", env: { ...process.env, HOME: maison } }).stdout.trim();
};

test("SOB-7 · un serveur au nom ponctué et appelé n'est jamais proposé", () => {
  const rien = "nothing unused in 1 session";
  for (const [nom, outil] of [["Foo (beta)", "mcp__Foo__beta___lire"], ["a__b", "mcp__a__b__lire"]]) {
    const annonces = [annonce("mcp_instructions_delta", nom), annonce("deferred_tools_delta", outil)];
    assert.equal(usage([...annonces, appel(outil)]), rien);
    assert.equal(usage(annonces), `${nom.replace(/[^\w-]/g, "_")} · 0 call in 1 session`);
  }
});

test("SOB-7 · un appel fait par un agent parti d'un autre dossier compte", () => {
  assert.equal(usage([annonce("mcp_instructions_delta", "figma")], [appel("mcp__figma__lire", "/ailleurs")]), "nothing unused in 1 session");
});
