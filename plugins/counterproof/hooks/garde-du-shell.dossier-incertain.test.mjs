import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { passe, refuse } from "./essais-de-la-garde.mjs";
import { refusDuBreaker } from "./garde-du-breaker.mjs";

const S = realpathSync(mkdtempSync(join(tmpdir(), "incertain-")));
const DEPOT = fileURLToPath(new URL("..", import.meta.url)).replace(/\/$/, "");
const depuis = { racine: DEPOT, cwd: DEPOT };

test("SOB-5 · un cd plus loin dans une boucle vaut pour le tour suivant", () => {
  const boucles = [
    `cd ${S}; for d in a b; do ls > x.ts; cd ${DEPOT}; done`,
    `cd ${S}; while read p; do ls > x.ts; cd ${DEPOT}; done < ${S}/l`,
    `cd ${S}; until false; do ls > x.ts; cd ${DEPOT}; done`,
    `cd ${S}; for d in a b; do { ls > x.ts; cd ${DEPOT}; }; done`,
    `cd ${S}; for d in a b; do ls > x.ts; cd $d; done`,
    `cd ${S}; for d in a b; do ls > x.ts; pushd ${DEPOT}; done`,
    `cd ${S}; select d in a b; do ls > x.ts; cd ${DEPOT}; done`,
    `for d in $VIDE; do cd ${S}; done; ls > x.ts`,
    `cd ${S}; for d in a b; do cd ${DEPOT}; continue; cd ${S}; done; ls > x.ts`,
  ];
  refuse(boucles, /redirection to `x\.ts`/, depuis);
  for (const command of boucles) assert.match(refusDuBreaker("breaker", "Bash", { command }, DEPOT) ?? "", /redirection to x\.ts/, command);
  passe([`cd ${S}; for n in 1 2; do node m.mjs $n > m-$n.log; done`, `cd ${S}; for d in a b; do ls > x.ts; (cd ${DEPOT}; ls); done`, `for d in a b; do (cd ${S}; ls > x.ts); done`], depuis);
});

test("SOB-5 · tout ce qui peut changer de dossier rend la cible relative illisible", () => {
  for (const geste of [`chdir ${DEPOT}`, `c=cd; $c ${DEPOT}`, `trap "cd ${DEPOT}" DEBUG`, `alias ls="cd ${DEPOT}"`, `command -p cd ${DEPOT}`]) {
    refuse([`cd ${S}; ${geste}; ls > x.ts`], /redirection to `x\.ts`/, depuis);
    passe([`cd ${S}; ${geste}; ls > ${S}/x.log`], depuis);
  }
  refuse([`f() { return; cd ${S}; }; f; ls > x.ts`], /redirection to `x\.ts`/, depuis);
});

test("SOB-5 · un descripteur dupliqué n'est pas un fichier", () => {
  passe(["echo a >& 2", "echo a 2>& 1", 'echo a >&"$fd"', "echo a >&2", "echo a 2>&1", "echo a 2>&-"], depuis);
  refuse(["echo a >& hooks/x.ts", 'echo a >& "hooks/x.ts"', "echo a >&hooks/x.ts"], /redirection to `hooks\/x\.ts`/, depuis);
});

test("SOB-5 · un répertoire temporaire absent ne désarme aucune garde", () => {
  for (const [garde, entree] of [
    ["garde-du-shell.mjs", { tool_name: "Bash", cwd: "/tmp", tool_input: { command: "git push --no-verify" } }],
    ["garde-du-breaker.mjs", { agent_type: "counterproof:breaker", tool_name: "Bash", cwd: "/tmp", tool_input: { command: "rm a.ts" } }],
  ]) {
    const script = fileURLToPath(new URL(`./${garde}`, import.meta.url));
    const { status, stderr } = spawnSync(process.execPath, [script], { input: JSON.stringify(entree), encoding: "utf8", env: { ...process.env, TMPDIR: join(S, "absent") } });
    assert.equal(status, 2, stderr);
  }
});
