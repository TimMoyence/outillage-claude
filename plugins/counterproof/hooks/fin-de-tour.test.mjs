import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const SCRIPT = fileURLToPath(new URL("./fin-de-tour.mjs", import.meta.url));

const ecriture = (chemin) => ({ type: "assistant", message: { content: [{ type: "tool_use", name: "Edit", input: { file_path: chemin } }] } });
const demande = { type: "user", message: { content: "tour" } };

const ecrire = (chemin, contenu) => {
  mkdirSync(dirname(chemin), { recursive: true });
  writeFileSync(chemin, contenu);
};

const executable = (chemin, corps) => {
  ecrire(chemin, `#!/usr/bin/env node\n${corps}\n`);
  chmodSync(chemin, 0o755);
};

const TRACE = `const { appendFileSync } = require("node:fs"); const trace = (outil) => appendFileSync(process.env.TRACE_DES_OUTILS, JSON.stringify({ outil, cwd: process.cwd(), args: process.argv.slice(2) }) + "\\n");`;

const ESLINT = `${TRACE} trace("eslint");
const { readFileSync } = require("node:fs");
const rouges = process.argv.slice(2).filter((a) => a.endsWith(".ts") && readFileSync(a, "utf8").includes("LINT_RED"));
for (const f of rouges) console.log(f + "\\n  1:1  error  'x' is defined but never used  no-unused-vars");
process.exit(rouges.length > 0 ? 1 : 0);`;

const BIOME = `${TRACE} trace("biome");
const { readFileSync } = require("node:fs");
const rouges = process.argv.slice(2).filter((a) => a.endsWith(".ts") && readFileSync(a, "utf8").includes("BIOME_RED"));
for (const f of rouges) console.log(f + ":1:1 lint/suspicious/noDebugger");
process.exit(rouges.length > 0 ? 1 : 0);`;

const TSC = `const { readFileSync } = require("node:fs"); const sortie = readFileSync(process.argv[2], "utf8"); process.stdout.write(sortie); process.exit(sortie.trim() ? 1 : 0);`;

const TURBO = `${TRACE} trace("turbo");
const { readFileSync } = require("node:fs"); const sortie = readFileSync(process.env.SORTIE_DE_TURBO, "utf8"); process.stdout.write(sortie); process.exit(sortie.trim() ? 1 : 0);`;

const depot = ({ eslint = true, biome = false, typecheck = false, turbo = false } = {}) => {
  const racine = realpathSync(mkdtempSync(join(tmpdir(), "fin-de-tour-")));
  spawnSync("git", ["init", "-q", racine]);
  ecrire(join(racine, "package.json"), JSON.stringify({ name: "racine", private: true }));
  ecrire(join(racine, "apps/web/package.json"), JSON.stringify({ name: "@x/web", scripts: typecheck ? { typecheck: `node ${join(racine, "tsc.cjs")} ${join(racine, "tsc-sortie.txt")}` } : {} }));
  ecrire(join(racine, "tsc.cjs"), TSC);
  ecrire(join(racine, "tsc-sortie.txt"), "");
  ecrire(join(racine, "turbo-sortie.txt"), "");
  if (eslint) {
    ecrire(join(racine, "eslint.config.mjs"), "export default [];\n");
    executable(join(racine, "node_modules/.bin/eslint"), ESLINT);
  }
  if (biome) {
    ecrire(join(racine, "biome.json"), "{}\n");
    executable(join(racine, "node_modules/.bin/biome"), BIOME);
  }
  if (turbo) {
    ecrire(join(racine, "turbo.json"), "{}\n");
    executable(join(racine, "node_modules/.bin/turbo"), TURBO);
  }
  for (const nom of ["a.ts", "b.ts"]) ecrire(join(racine, "apps/web/src", nom), "export const ok = 1;\n");
  ecrire(join(racine, "notes.md"), "");
  return racine;
};

let sessions = 0;
const tour = (racine, ecrits, { relance = false, session = `s${++sessions}-${process.pid}` } = {}) => {
  const transcription = join(racine, "session.jsonl");
  writeFileSync(transcription, [demande, ...ecrits.map(ecriture)].map((ligne) => JSON.stringify(ligne)).join("\n"));
  const trace = join(racine, "trace.jsonl");
  writeFileSync(trace, "");
  const sortie = spawnSync(process.execPath, [SCRIPT], {
    input: JSON.stringify({ transcript_path: transcription, cwd: racine, session_id: session, stop_hook_active: relance }),
    encoding: "utf8",
    env: { ...process.env, TRACE_DES_OUTILS: trace, SORTIE_DE_TURBO: join(racine, "turbo-sortie.txt") },
  });
  const appels = readFileSync(trace, "utf8").split("\n").filter(Boolean).map((ligne) => JSON.parse(ligne));
  return { ...sortie, appels, session };
};

const fichier = (racine, nom) => join(racine, "apps/web/src", nom);

test("eslint juge une fois, depuis le dossier de sa config, les seuls fichiers JS ou TS existants que le tour a ecrits", () => {
  const racine = depot();
  ecrire(fichier(racine, "a.ts"), "const x = 1; // LINT_RED\n");
  const sortie = tour(racine, [fichier(racine, "a.ts"), fichier(racine, "a.ts"), join(racine, "absent.ts"), join(racine, "notes.md"), "/ailleurs/c.ts"]);
  assert.equal(sortie.status, 2);
  assert.match(sortie.stderr, /no-unused-vars/);
  assert.match(sortie.stderr, /a\.ts/);
  const eslint = sortie.appels.filter((appel) => appel.outil === "eslint");
  assert.equal(eslint.length, 1);
  assert.equal(eslint[0].cwd, racine);
  assert.deepEqual(eslint[0].args.filter((a) => !a.startsWith("-") && a.endsWith(".ts")), [fichier(racine, "a.ts")]);
  assert.ok(eslint[0].args.includes("--max-warnings=0"));
  assert.ok(eslint[0].args.includes("--cache"));
});

test("un tour vert, ou sans fichier jugeable, ou sans outil installe, passe sans rien dire", () => {
  const vert = depot();
  const sortieVerte = tour(vert, [fichier(vert, "a.ts")]);
  assert.equal(sortieVerte.status, 0);
  assert.equal(sortieVerte.stderr, "");
  assert.equal(tour(vert, [join(vert, "notes.md")]).appels.length, 0);
  const nu = depot({ eslint: false });
  ecrire(fichier(nu, "a.ts"), "LINT_RED\n");
  assert.equal(tour(nu, [fichier(nu, "a.ts")]).status, 0);
});

test("le typecheck du paquet touche ne bloque que sur une erreur qui nomme un fichier ecrit par ce tour", () => {
  const racine = depot({ typecheck: true });
  ecrire(join(racine, "tsc-sortie.txt"), "src/b.ts(3,1): error TS2304: Cannot find name 'voisin'.\n");
  assert.equal(tour(racine, [fichier(racine, "a.ts")]).status, 0);
  ecrire(join(racine, "tsc-sortie.txt"), "src/b.ts(3,1): error TS2304: Cannot find name 'voisin'.\nsrc/a.ts(1,7): error TS2322: Type 'string' is not assignable to type 'number'.\n  suite du message\n");
  const sortie = tour(racine, [fichier(racine, "a.ts")]);
  assert.equal(sortie.status, 2);
  assert.match(sortie.stderr, /src\/a\.ts\(1,7\): error TS2322/);
  assert.match(sortie.stderr, /suite du message/);
  assert.doesNotMatch(sortie.stderr, /voisin/);
});

test("un typecheck qui echoue sans aucun diagnostic localise bloque au lieu de passer en silence", () => {
  const racine = depot({ typecheck: true });
  ecrire(join(racine, "tsc-sortie.txt"), "error TS5083: Cannot read file 'tsconfig.json'.\n");
  const sortie = tour(racine, [fichier(racine, "a.ts")]);
  assert.equal(sortie.status, 2);
  assert.match(sortie.stderr, /TS5083/);
});

test("avec turbo, un seul typecheck filtre sur les paquets touches, et l'erreur se rattache au paquet qui la prefixe", () => {
  const racine = depot({ typecheck: true, turbo: true });
  ecrire(join(racine, "turbo-sortie.txt"), "@x/web:typecheck: src/a.ts(2,3): error TS2554: Expected 1 arguments, but got 0.\n@x/autre:typecheck: src/a.ts(9,9): error TS2304: ailleurs\n");
  const sortie = tour(racine, [fichier(racine, "a.ts")]);
  assert.equal(sortie.status, 2);
  assert.match(sortie.stderr, /TS2554/);
  assert.doesNotMatch(sortie.stderr, /ailleurs/);
  const turbo = sortie.appels.filter((appel) => appel.outil === "turbo");
  assert.equal(turbo.length, 1);
  assert.deepEqual(turbo[0].args.slice(0, 2), ["run", "typecheck"]);
  assert.ok(turbo[0].args.includes("--filter=@x/web"));
});

test("biome lint juge les fichiers du tour quand le depot le porte", () => {
  const racine = depot({ biome: true });
  ecrire(fichier(racine, "b.ts"), "debugger; // BIOME_RED\n");
  const sortie = tour(racine, [fichier(racine, "b.ts")]);
  assert.equal(sortie.status, 2);
  assert.match(sortie.stderr, /noDebugger/);
  const biome = sortie.appels.find((appel) => appel.outil === "biome");
  assert.deepEqual(biome.args.slice(0, 1), ["lint"]);
});

test("le meme rouge rendu apres une relance passe sans bloquer, un rouge different bloque encore", () => {
  const racine = depot();
  ecrire(fichier(racine, "a.ts"), "LINT_RED\n");
  const premier = tour(racine, [fichier(racine, "a.ts")]);
  assert.equal(premier.status, 2);
  const identique = tour(racine, [fichier(racine, "a.ts")], { relance: true, session: premier.session });
  assert.equal(identique.status, 0);
  assert.match(identique.stderr, /same red/);
  ecrire(fichier(racine, "b.ts"), "LINT_RED\n");
  assert.equal(tour(racine, [fichier(racine, "a.ts"), fichier(racine, "b.ts")], { relance: true, session: premier.session }).status, 2);
});
