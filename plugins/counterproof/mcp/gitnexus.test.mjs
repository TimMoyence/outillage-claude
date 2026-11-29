import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const LANCEUR = fileURLToPath(new URL("./gitnexus.mjs", import.meta.url));

const lancerAvec = (corps, entree) => {
  const outils = mkdtempSync(join(tmpdir(), "gitnexus-"));
  writeFileSync(join(outils, "gitnexus"), `#!/bin/sh\n${corps}\n`);
  chmodSync(join(outils, "gitnexus"), 0o755);
  return spawnSync(process.execPath, [LANCEUR], { input: entree, encoding: "utf8", env: { ...process.env, PATH: `${outils}${delimiter}${process.env.PATH}` } });
};

test("le lanceur demarre gitnexus mcp installe par l'utilisateur et lui passe stdin et stdout", () => {
  const sortie = lancerAvec('echo "args=$*"; cat', '{"jsonrpc":"2.0"}');
  assert.deepEqual({ code: sortie.status, sortie: sortie.stdout }, { code: 0, sortie: 'args=mcp\n{"jsonrpc":"2.0"}' });
});

test("le lanceur rend le code de sortie de gitnexus", () => {
  assert.equal(lancerAvec("exit 3", "").status, 3);
});

test("sans gitnexus installe, le lanceur echoue en nommant son installation", () => {
  const sortie = spawnSync(process.execPath, [LANCEUR], { input: "", encoding: "utf8", env: { ...process.env, PATH: mkdtempSync(join(tmpdir(), "vide-")) } });
  assert.equal(sortie.status, 1);
  assert.match(sortie.stderr, /gitnexus is not installed: npm install -g gitnexus/);
});
