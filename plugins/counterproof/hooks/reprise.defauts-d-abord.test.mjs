import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const SCRIPT = fileURLToPath(new URL("./reprise.mjs", import.meta.url));
const REGLE_1 = /^1\. \*\*The code is the evidence\.\*\*/m;
const REGLE_10 = /^10\. \*\*A hook refusal names the form that passes\.\*\*/m;
const REGLE_11 = /^11\. \*\*What is wrong comes first\.\*\*/m;

const contexteSans = (reglesDesactivees) => {
  const donnees = mkdtempSync(join(tmpdir(), "defauts-donnees-"));
  writeFileSync(join(donnees, "counterproof.json"), JSON.stringify({ humain: "Ada", profils: {}, reglesDesactivees }));
  const sortie = spawnSync(process.execPath, [SCRIPT], {
    input: JSON.stringify({ source: "startup", cwd: realpathSync(mkdtempSync(join(tmpdir(), "defauts-"))) }),
    encoding: "utf8",
    env: { ...process.env, CLAUDE_PLUGIN_DATA: donnees },
  });
  assert.equal(sortie.status, 0, sortie.stderr);
  return JSON.parse(sortie.stdout).hookSpecificOutput.additionalContext;
};

test("PRA-2 · ce qui ne va pas se dit en premier", () => {
  const complet = contexteSans([]);
  assert.match(complet, REGLE_11);
  assert.match(complet, /say what was checked/);
  assert.ok(complet.search(REGLE_10) < complet.search(REGLE_11));
  assert.ok(complet.search(REGLE_11) < complet.indexOf("The shell forms the guards refuse most often"));

  const sansLaOnzieme = contexteSans([11]);
  assert.match(sansLaOnzieme, REGLE_10);
  assert.doesNotMatch(sansLaOnzieme, REGLE_11);
  assert.doesNotMatch(sansLaOnzieme, /say what was checked/);

  const sansLaPremiere = contexteSans([1]);
  assert.doesNotMatch(sansLaPremiere, REGLE_1);
  assert.match(sansLaPremiere, REGLE_11);
});
