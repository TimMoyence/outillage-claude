import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { refusDuShell } from "../../../hooks/garde-du-shell.mjs";
import { mesurer } from "./vitesse.mjs";

const SCRIPT = fileURLToPath(new URL("./vitesse.mjs", import.meta.url));
const VERROU = "/tmp/counterproof.suites.lock";
const PROFIL = ".claude/counterproof.json";

const depot = (profil = {}) => {
  const racine = realpathSync(mkdtempSync(join(tmpdir(), "vitesse-")));
  spawnSync("git", ["init", "-q", racine]);
  mkdirSync(join(racine, ".claude"));
  writeFileSync(join(racine, PROFIL), JSON.stringify({ profil }));
  return racine;
};
const lancer = (racine, ...commandes) => {
  const { status, stdout, stderr } = spawnSync(process.execPath, [SCRIPT, ...commandes], { cwd: racine, encoding: "utf8" });
  return { status, stderr, lignes: stdout.split("\n").filter(Boolean).map((ligne) => JSON.parse(ligne)) };
};
const simuler = (passages, durees) => {
  let instant = 0;
  const lignes = [];
  const gestes = [];
  const jouer = (_racine, commande) => {
    gestes.push(`debut ${commande}`, `${lignes.length} lignes`);
    instant += passages[commande].ms;
    gestes.push(`fin ${commande}`);
    return passages[commande];
  };
  const code = mesurer(Object.keys(passages), { racine: "/", durees, jouer, maintenant: () => instant, dire: (ligne) => lignes.push(ligne) });
  return { code, lignes, gestes };
};

test("VIT-1 · chaque commande a sa durée", () => {
  const { code, lignes, gestes } = simuler({ "pnpm test": { ms: 12_340, exit: 0 }, "pnpm lint": { ms: 980, exit: 1 }, "pnpm build": { ms: 2000, exit: null, coupure: "SIGKILL" } });
  assert.equal(code, 1);
  assert.deepEqual(lignes, [
    { commande: "pnpm test", secondes: 12.3, exit: 0 },
    { commande: "pnpm lint", secondes: 1, exit: 1 },
    { commande: "pnpm build", secondes: 2, exit: null, coupure: "SIGKILL" },
    { durees: [{ commande: "pnpm test", secondes: 12.3 }] },
  ]);
  assert.deepEqual(gestes, ["debut pnpm test", "0 lignes", "fin pnpm test", "debut pnpm lint", "1 lignes", "fin pnpm lint", "debut pnpm build", "2 lignes", "fin pnpm build"]);
});

test("VIT-1 · une commande réussie dit sa durée d'avant", () => {
  const avant = [{ commande: "pnpm test", secondes: 72 }, { commande: "pnpm lint", secondes: 9 }];
  const { code, lignes } = simuler({ "pnpm test": { ms: 31_000, exit: 0 }, "pnpm lint": { ms: 8000, exit: 2 } }, avant);
  assert.equal(code, 1);
  assert.deepEqual(lignes[0], { commande: "pnpm test", secondes: 31, exit: 0, avant: 72 });
  assert.deepEqual(lignes[1], { commande: "pnpm lint", secondes: 8, exit: 2 });
  for (const durees of [undefined, null, {}, [null]]) assert.deepEqual(simuler({ "pnpm test": { ms: 1000, exit: 0 } }, durees), { ...simuler({ "pnpm test": { ms: 1000, exit: 0 } }), code: 0 });
});

test("VIT-1 · le dépôt n'est jamais modifié, et le profil donne la durée d'avant", () => {
  const racine = depot({ durees: [{ commande: "pwd", secondes: 5 }] });
  const contenu = readFileSync(join(racine, PROFIL), "utf8");
  const { status, lignes } = lancer(racine, "pwd", "kill -KILL $$");
  assert.equal(status, 1);
  assert.equal(lignes.length, 3);
  assert.equal(lignes[0].avant, 5);
  assert.equal(lignes[1].coupure, "SIGKILL");
  assert.deepEqual(lignes[2].durees.map(({ commande }) => commande), ["pwd"]);
  assert.equal(readFileSync(join(racine, PROFIL), "utf8"), contenu);
  assert.deepEqual(readdirSync(racine).sort(), [".claude", ".git"]);
});

test("VIT-1 · sans commande, ou avec une commande qui reprend le verrou, rien n'est joué", () => {
  const racine = depot();
  const vide = lancer(racine);
  assert.equal(vide.status, 2);
  assert.match(vide.stderr, /vitesse\.mjs "<command>"/);
  const verrouillee = lancer(racine, "touch joue", `lockf -k ${VERROU} pnpm test`);
  assert.equal(verrouillee.status, 2);
  assert.match(verrouillee.stderr, /give the command without lockf/);
  assert.deepEqual(readdirSync(racine).sort(), [".claude", ".git"]);
});

test("VIT-1 · la garde exige le verrou des suites devant vitesse.mjs", () => {
  const racine = depot();
  const juger = (commande) => refusDuShell(commande, { racine, cwd: racine, verrouDesSuites: VERROU });
  for (const commande of [`node ${SCRIPT} "pnpm test"`, `cd ${racine} && node --no-warnings ${SCRIPT} "pnpm test" "pnpm lint"`, `V=${SCRIPT}; node "$V" "pnpm test"`, `M="node ${SCRIPT}"; $M "pnpm test"`, `lockf -k /tmp/autre.lock node ${SCRIPT} "pnpm test"`])
    assert.match(juger(commande) ?? "", /one full suite at a time on this machine/, commande);
  for (const commande of [`lockf -k ${VERROU} node ${SCRIPT} "pnpm test"`, `node ${SCRIPT} --accelerations`, `M="node ${SCRIPT}"; $M --accelerations`, `git diff -- ${SCRIPT}`, "node scripts/vitesse-du-vent.mjs a", `node formes.mjs HEAD ${SCRIPT}`, `node --check ${SCRIPT}`, `node -e 'import("${SCRIPT}")'`])
    assert.equal(juger(commande), null, commande);
});
