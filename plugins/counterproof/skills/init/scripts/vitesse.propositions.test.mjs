import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { manifestes } from "./profil.mjs";
import { accelerationsPour } from "./vitesse.mjs";

const SCRIPT = fileURLToPath(new URL("./vitesse.mjs", import.meta.url));
const TS7 = "TypeScript 7";
const VITEST = "vitest related";
const JEST = "jest --findRelatedTests";
const SWC = "SWC";

const depot = (paquets, profil) => {
  const racine = realpathSync(mkdtempSync(join(tmpdir(), "propositions-")));
  spawnSync("git", ["init", "-q", racine]);
  const poser = (chemin, contenu) => {
    mkdirSync(dirname(join(racine, chemin)), { recursive: true });
    writeFileSync(join(racine, chemin), JSON.stringify(contenu));
  };
  paquets.forEach((devDependencies, rang) => poser(rang === 0 ? "package.json" : `apps/p${rang}/package.json`, { devDependencies }));
  if (profil) poser(".claude/counterproof.json", { profil });
  return racine;
};
const nommees = (paquets, profil) => {
  const propositions = accelerationsPour(depot(paquets, profil));
  for (const { geste, risque, source } of propositions) {
    assert.ok(geste && risque, JSON.stringify({ geste, risque }));
    assert.match(source, /^https:\/\//);
  }
  return [TS7, VITEST, JEST, SWC].filter((nom) => propositions.some(({ geste }) => geste.includes(nom)));
};

test("VIT-2 · les accélérations suivent les versions", () => {
  for (const typescript of ["^5", "~6.0.3", "5.9.2", "6"]) assert.deepEqual(nommees([{ typescript }]), [TS7], typescript);
  assert.deepEqual(nommees([{ vitest: "catalog:" }]), [VITEST]);
  assert.deepEqual(nommees([{ vitest: "^4" }, { jest: "^30" }]), [VITEST, JEST]);
  for (const cli of ["^11.0.0", "10.4.9"]) assert.deepEqual(nommees([{ "@nestjs/core": cli, "@nestjs/cli": cli }]), [SWC]);
  const [typecheck] = accelerationsPour(depot([{ typescript: "^5" }]));
  assert.match(typecheck.geste, /typecheck only/);
  assert.match(typecheck.risque, /typescript-eslint.*ts-jest/);
  assert.equal(typecheck.source, "https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/");
});

test("VIT-2 · TypeScript 7 ne se propose pas à un outil qui embarque le compilateur", () => {
  for (const outil of ["@angular/core", "vue-tsc", "svelte-check", "@astrojs/check"]) assert.deepEqual(nommees([{ typescript: "^5" }, { [outil]: "^3" }]), [], outil);
  for (const typescript of ["^7.0.2", "npm:@typescript/typescript6@^6.0.2", "^4.9", "catalog:", "workspace:*", "latest", "*", ">=5"]) assert.deepEqual(nommees([{ typescript }]), [], typescript);
  assert.deepEqual(nommees([{ typescript: "^5" }, { typescript: "^7" }]), []);
});

test("VIT-2 · SWC demande une CLI Nest lisible, en 10 ou plus", () => {
  const nest = { "@nestjs/core": "^11" };
  assert.deepEqual(nommees([nest]), []);
  for (const cli of ["^9.5", "catalog:"]) assert.deepEqual(nommees([{ ...nest, "@nestjs/cli": cli }]), [], cli);
  assert.deepEqual(nommees([{ ...nest, "@nestjs/cli": "^11", "@swc/core": "^1" }]), []);
});

test("VIT-2 · ce que le profil porte déjà, ou ce que rien n'annonce, ne se propose pas", () => {
  assert.deepEqual(nommees([{ vitest: "^4", jest: "^30" }], { cible: "`pnpm exec vitest related --run <fichiers>`, `pnpm exec jest --findRelatedTests <fichiers>`" }), []);
  assert.deepEqual(nommees([{ express: "^5" }]), []);
  assert.deepEqual(nommees([]), []);
});

test("VIT-2 · --accelerations imprime une ligne par proposition, sans rien jouer", () => {
  const racine = depot([{ vitest: "^4", typescript: "^5" }]);
  assert.deepEqual(manifestes(racine).map(({ chemin }) => chemin), ["package.json"]);
  const { status, stdout } = spawnSync(process.execPath, [SCRIPT, "--accelerations"], { cwd: racine, encoding: "utf8" });
  assert.equal(status, 0);
  assert.match(stdout, /TypeScript 7.*\n.*vitest related/);
  assert.deepEqual(stdout.trim().split("\n").map((ligne) => JSON.parse(ligne)), accelerationsPour(racine));
});
