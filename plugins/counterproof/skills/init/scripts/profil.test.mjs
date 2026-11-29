import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { derivesDu, profilDetecte, propositionPour } from "./profil.mjs";

const SCRIPT = fileURLToPath(new URL("./profil.mjs", import.meta.url));

const depot = (nom, fichiers) => {
  const racine = join(realpathSync(mkdtempSync(join(tmpdir(), "init-"))), nom);
  Object.entries(fichiers).forEach(([chemin, contenu]) => {
    mkdirSync(dirname(join(racine, chemin)), { recursive: true });
    writeFileSync(join(racine, chemin), typeof contenu === "string" ? contenu : JSON.stringify(contenu));
  });
  spawnSync("git", ["init", "-q", racine]);
  spawnSync("git", ["-C", racine, "add", "."]);
  return racine;
};

const BOUTIQUE = {
  "pnpm-lock.yaml": "",
  "package.json": { scripts: { e2e: "playwright test", "test:integration": "vitest -c it", test: "vitest run" } },
  "apps/web/package.json": { scripts: { typecheck: "tsc -b" }, devDependencies: { vitest: "3", eslint: "9", typescript: "5" } },
  "compose.yaml": "services: {}",
};

test("un monorepo pnpm donne ses commandes ciblees par paquet, ses passages longs et son compose", () => {
  assert.deepEqual(profilDetecte(depot("Boutique", BOUTIQUE)), {
    cible: "`pnpm --filter <paquet> exec vitest run <fichiers>`, `pnpm exec eslint <fichiers>`",
    typecheck: "`pnpm --filter <paquet> run typecheck`",
    scriptsCibles: ["e2e", "test:integration"],
    docker: { prefixe: "boutique", compose: "`docker compose`" },
  });
});

test("le prefixe docker vient du nom du compose, sinon du projet nomme par un script, sinon du premier mot du dossier", () => {
  const prefixe = (nom, fichiers) => profilDetecte(depot(nom, { "package.json": {}, ...fichiers })).docker.prefixe;
  assert.equal(prefixe("Site-New", { "compose.yaml": "name: vitrine-dev\nservices: {}" }), "vitrine");
  assert.equal(prefixe("Site-New", { "docker-compose.yml": "services: {}", "package.json": { scripts: { "docker:dev": "docker compose --project-name shop-dev up" } } }), "shop");
  assert.equal(prefixe("Site-New", { "docker-compose.yml": "services: {}" }), "site");
});

test("un chemin qui n'est pas un dossier sort en panne au lieu d'un profil vide", () => {
  const sortie = spawnSync(process.execPath, [SCRIPT, join(tmpdir(), "init-absent-depot")], { encoding: "utf8" });
  assert.equal(sortie.status, 2);
  assert.match(sortie.stderr, /init-absent-depot is not a folder/);
});

test("un depot npm sous jest sans script de typecheck prend tsc sur son tsconfig, et un depot sans test prend node --test", () => {
  const npm = depot("api", { "package-lock.json": "", "package.json": { devDependencies: { jest: "29", typescript: "5", "@biomejs/biome": "1" } }, "tsconfig.json": "{}" });
  assert.deepEqual(profilDetecte(npm), {
    cible: "`npm exec -- jest <fichiers>`, `npm exec -- biome check <fichiers>`",
    typecheck: "`npm exec -- tsc -p tsconfig.json --noEmit`",
    scriptsCibles: [],
  });
  assert.equal(profilDetecte(depot("outil", { "package.json": {} })).cible, "`node --test <fichiers>`");
});

test("python et php se lisent dans pyproject et composer", () => {
  assert.deepEqual(profilDetecte(depot("calcul", { "pyproject.toml": "[project.optional-dependencies]\ndev = ['pytest', 'ruff', 'mypy']\n" })), {
    cible: "`python -m pytest <fichiers>`, `ruff check <fichiers>`",
    typecheck: "`mypy <fichiers>`",
    scriptsCibles: [],
  });
  assert.deepEqual(profilDetecte(depot("site", { "composer.json": { "require-dev": { "phpunit/phpunit": "11", "phpstan/phpstan": "2" } } })), {
    cible: "`vendor/bin/phpunit <fichiers>`",
    typecheck: "`vendor/bin/phpstan analyse <fichiers>`",
    scriptsCibles: [],
  });
});

test("la proposition garde le profil versionne, puis celui de la machine, avant ce que la detection devine", () => {
  const racine = depot("Boutique", { ...BOUTIQUE, ".claude/counterproof.json": { profil: { cible: "`pnpm test:vite <fichiers>`" } } });
  const { profil } = propositionPour(racine, { Boutique: { strykerEnPause: true, typecheck: "`pnpm -r typecheck`" } });
  assert.equal(profil.cible, "`pnpm test:vite <fichiers>`");
  assert.equal(profil.typecheck, "`pnpm -r typecheck`");
  assert.equal(profil.strykerEnPause, true);
  assert.deepEqual(profil.scriptsCibles, ["e2e", "test:integration"]);
});

test("la verification nomme ce que le profil versionne cite et que le depot n'a plus", () => {
  const racine = depot("Boutique", BOUTIQUE);
  assert.deepEqual(derivesDu(racine), ["no .claude/counterproof.json: /counterproof:init writes it"]);
  const juste = profilDetecte(racine);
  mkdirSync(join(racine, ".claude"));
  writeFileSync(join(racine, ".claude", "counterproof.json"), JSON.stringify({ profil: juste }));
  assert.deepEqual(derivesDu(racine), []);
  writeFileSync(
    join(racine, ".claude", "counterproof.json"),
    JSON.stringify({
      profil: {
        ...juste,
        cible: "`pnpm exec jest <fichiers>`, `pnpm run lint:vite`",
        scriptsCibles: ["e2e", "test:mutation"],
        migrations: { dossier: "apps/api/migrations", scripts: [] },
      },
    }),
  );
  assert.deepEqual(derivesDu(racine), [
    "cible: the tool jest is in no package.json",
    "cible: the script lint:vite does not exist",
    "scriptsCibles: the script test:mutation does not exist",
    "migrations: the folder apps/api/migrations does not exist",
  ]);
  const sortie = spawnSync(process.execPath, [SCRIPT, racine, "--verifier"], { encoding: "utf8" });
  assert.equal(sortie.status, 1);
  assert.match(sortie.stdout, /^DERIVE=4\n/);
});
