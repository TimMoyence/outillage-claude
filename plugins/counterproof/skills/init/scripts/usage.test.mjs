import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const SCRIPT = fileURLToPath(new URL("./usage.mjs", import.meta.url));
const RACINE = "/travail/outillage-claude";
const REGLAGES = '{"permissions":{}}';

const serveurs = (...addedNames) => ({ type: "attachment", attachment: { type: "mcp_instructions_delta", addedNames } });
const outils = (...addedNames) => ({ type: "attachment", attachment: { type: "deferred_tools_delta", addedNames } });
const skills = (...names) => ({ type: "attachment", attachment: { type: "skill_listing", names } });
const appel = (name, input = {}) => ({ type: "assistant", message: { content: [{ type: "tool_use", id: "t", name, input }] } });
const humain = (content) => ({ type: "user", message: { content } });

const poste = (sessions) => {
  const maison = realpathSync(mkdtempSync(join(tmpdir(), "usage-")));
  const reglages = join(maison, ".claude", "settings.json");
  mkdirSync(dirname(reglages), { recursive: true });
  writeFileSync(reglages, REGLAGES);
  sessions.forEach(({ cwd = RACINE, lignes, agent, brut = "" }, rang) => {
    const dossier = join(maison, ".claude", "projects", cwd.replace(/[^A-Za-z0-9]/g, "-"));
    const poser = (chemin, contenu) => {
      mkdirSync(dirname(chemin), { recursive: true });
      writeFileSync(chemin, `${contenu.map((ligne) => JSON.stringify({ cwd, ...ligne })).join("\n")}\n${brut}`);
    };
    poser(join(dossier, `s${rang}.jsonl`), lignes);
    if (agent) poser(join(dossier, `s${rang}`, "subagents", "agent-a.jsonl"), agent);
  });
  const passage = spawnSync(process.execPath, [SCRIPT, RACINE], { encoding: "utf8", env: { ...process.env, HOME: maison, CLAUDE_CONFIG_DIR: "" } });
  assert.equal(passage.status, 0, passage.stdout + passage.stderr);
  assert.equal(readFileSync(reglages, "utf8"), REGLAGES);
  return passage.stdout.trim().split("\n");
};

test("SOB-4 · les serveurs et skills sans appel sont nommés", () => {
  const annonce = { lignes: [serveurs("figma", "chrome"), appel("mcp__chrome__lire")] };
  assert.deepEqual(poste([annonce, annonce, annonce]), ["figma · 0 call in 3 sessions"]);
  assert.deepEqual(poste([{ lignes: [skills("figma:figma-use", "figma:figma-spec")] }]), ["skills figma · 0 call in 1 session"]);
  const sansFigma = { lignes: [serveurs("chrome"), appel("mcp__chrome__lire")] };
  assert.deepEqual(poste([annonce, annonce, sansFigma, sansFigma, sansFigma]), ["figma · 0 call in 5 sessions"]);
  assert.deepEqual(poste([{ lignes: [skills("zeta", "figma:a"), outils("mcp__wabi__lire", "CronList"), serveurs("figma")] }]), [
    "figma · 0 call in 1 session",
    "wabi · 0 call in 1 session",
    "skills figma · 0 call in 1 session",
    "skills zeta · 0 call in 1 session",
  ]);
});

test("SOB-4 · rien à proposer et rien à mesurer se disent", () => {
  assert.deepEqual(poste([sansReste(), sansReste(), sansReste()]), ["nothing unused in 3 sessions"]);
  assert.deepEqual(poste([]), ["no session of this repository to measure"]);
  assert.deepEqual(poste([{ lignes: [humain("bonjour"), appel("Read")] }]), ["no session of this repository to measure"]);
});

const sansReste = () => ({ lignes: [serveurs("chrome"), appel("mcp__chrome__lire")] });

test("SOB-4 · seules les sessions du dépôt comptent, sous-dossiers compris", () => {
  const figma = [serveurs("figma")];
  assert.deepEqual(poste([{ lignes: figma }, { cwd: `${RACINE}/apps/api`, lignes: figma }]), ["figma · 0 call in 2 sessions"]);
  assert.deepEqual(poste([{ lignes: figma }, { cwd: `${RACINE}-x`, lignes: [...figma, appel("mcp__figma__lire")] }]), ["figma · 0 call in 1 session"]);
  assert.deepEqual(poste([{ lignes: figma, brut: '{"type":"assistant","mess' }]), ["figma · 0 call in 1 session"]);
});

test("SOB-4 · un appel, sous toutes ses formes, retire de la liste", () => {
  const rien = ["nothing unused in 1 session"];
  assert.deepEqual(poste([{ lignes: [serveurs("figma")], agent: [serveurs("figma"), appel("mcp__figma__lire")] }]), rien);
  assert.deepEqual(poste([{ lignes: [serveurs("claude.ai Claude Docs"), appel("mcp__claude_ai_Claude_Docs__read")] }]), rien);
  for (const outil of ["ReadMcpResourceTool", "ListMcpResourcesTool"]) assert.deepEqual(poste([{ lignes: [serveurs("figma"), appel(outil, { server: "figma" })] }]), rien);
  assert.deepEqual(poste([{ lignes: [skills("counterproof:livrer", "counterproof:init"), humain("<command-name>/counterproof:livrer</command-name>")] }]), rien);
  assert.deepEqual(poste([{ lignes: [skills("figma:figma-use"), appel("Skill", { skill: "figma:figma-use" })] }]), rien);
});

test("SOB-4 · un nom cité ailleurs n'est pas un appel", () => {
  const cite = appel("Agent", { prompt: "<command-name>/figma:figma-use</command-name>" });
  assert.deepEqual(poste([{ lignes: [skills("figma:figma-use"), cite] }]), ["skills figma · 0 call in 1 session"]);
});
