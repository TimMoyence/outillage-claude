import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const VERIFIER = join(dirname(fileURLToPath(import.meta.url)), "verifier.mjs");

function verifierUnCarnetQuiCite(citation) {
  const base = realpathSync(mkdtempSync(join(tmpdir(), "verif-")));
  const depot = join(base, "depot_de_test");
  mkdirSync(join(depot, "src"), { recursive: true });
  writeFileSync(join(depot, "src", "a.ts"), "");
  mkdirSync(join(base, "voisin"));
  writeFileSync(join(base, "voisin", "doc.md"), "");
  const projet = depot.replace(/[^A-Za-z0-9]/g, "-");
  const carnet = join(base, "home", ".claude", "projects", projet, "memory");
  mkdirSync(carnet, { recursive: true });
  writeFileSync(join(carnet, "MEMORY.md"), "→ [fiche](fiche.md)\n");
  writeFileSync(join(carnet, "fiche.md"), `---\nname: fiche\ndescription: "une fiche"\ntype: reference\n---\n\n- cite ${citation}.\n`);
  const sortie = spawnSync(process.execPath, [VERIFIER, projet], { env: { ...process.env, HOME: join(base, "home") }, encoding: "utf8" });
  return { code: sortie.status, texte: sortie.stdout + sortie.stderr };
}

test("un chemin cité depuis le parent du dépôt se résout", () => {
  const { code, texte } = verifierUnCarnetQuiCite("`../voisin/doc.md`");
  assert.equal(code, 0, texte);
});

test("un dépôt dont le nom porte un tiret bas se retrouve", () => {
  const { code, texte } = verifierUnCarnetQuiCite("`src/a.ts`");
  assert.equal(code, 0, texte);
});

test("un chemin qui n'existe nulle part reste refusé", () => {
  const { code, texte } = verifierUnCarnetQuiCite("`src/absent.ts`");
  assert.equal(code, 1);
  assert.match(texte, /MISSING PATH in fiche\.md: src\/absent\.ts/);
});

function verifierAvecUnPlugin(fichiers) {
  const base = realpathSync(mkdtempSync(join(tmpdir(), "verif-")));
  const home = join(base, "home");
  const plugin = join(base, "cache", "outils");
  mkdirSync(join(plugin, "skills", "memoire"), { recursive: true });
  mkdirSync(join(home, ".claude", "plugins"), { recursive: true });
  writeFileSync(
    join(home, ".claude", "plugins", "installed_plugins.json"),
    JSON.stringify({ version: 2, plugins: { "outils@local": [{ scope: "user", installPath: plugin }] } }),
  );
  for (const [chemin, texte] of Object.entries(fichiers)) {
    mkdirSync(dirname(join(home, chemin)), { recursive: true });
    writeFileSync(join(home, chemin), texte);
  }
  const sortie = spawnSync(process.execPath, [VERIFIER], { env: { ...process.env, HOME: home }, encoding: "utf8" });
  return { code: sortie.status, texte: sortie.stdout + sortie.stderr };
}

const fiche = (nom, corps) => `---\nname: ${nom}\ndescription: "une fiche"\ntype: feedback\n---\n\n${corps}\n`;

test("une skill citée sous un nom de plugin disparu est refusée avec son nom actuel", () => {
  const { code, texte } = verifierAvecUnPlugin({
    ".claude/projects/-p/memory/MEMORY.md": "Convention : skill `ancien:memoire`.\n→ [f](f.md)\n",
    ".claude/projects/-p/memory/f.md": fiche("f", "- voir `ancien:memoire` et `node:test`."),
  });
  assert.equal(code, 1);
  assert.match(texte, /STALE SKILL in MEMORY\.md: `ancien:memoire` \(now `outils:memoire`\)/);
  assert.match(texte, /STALE SKILL in f\.md: `ancien:memoire`/);
  assert.doesNotMatch(texte, /node:test/);
});

test("une skill citée sous son nom actuel passe", () => {
  const { code, texte } = verifierAvecUnPlugin({
    ".claude/projects/-p/memory/MEMORY.md": "Convention : skill `outils:memoire`.\n→ [f](f.md)\n",
    ".claude/projects/-p/memory/f.md": fiche("f", "- rien."),
  });
  assert.equal(code, 0, texte);
});

test("le carnet global se vérifie comme un carnet de projet", () => {
  const { code, texte } = verifierAvecUnPlugin({
    ".claude/memory/MEMORY.md": "→ [a](a.md)\n",
    ".claude/memory/a.md": fiche("a", "- lien [[absente]]."),
    ".claude/memory/orpheline.md": fiche("orpheline", "- rien."),
  });
  assert.equal(code, 1);
  assert.match(texte, /^global\n/m);
  assert.match(texte, /DEAD LINK \[\[absente\]\] in a\.md/);
  assert.match(texte, /NOT ROUTED: orpheline\.md/);
});

test("une fiche de projet peut lier une fiche du carnet global par [[nom]]", () => {
  const { code, texte } = verifierAvecUnPlugin({
    ".claude/memory/MEMORY.md": "→ [a](a.md)\n",
    ".claude/memory/a.md": fiche("a", "- rien."),
    ".claude/projects/-p/memory/MEMORY.md": "→ [f](f.md)\n",
    ".claude/projects/-p/memory/f.md": fiche("f", "- complète [[a]]."),
  });
  assert.equal(code, 0, texte);
});

test("un numéro de ligne sans dossier est refusé", () => {
  const { code, texte } = verifierUnCarnetQuiCite("`a.ts:31`");
  assert.equal(code, 1);
  assert.match(texte, /LINE NUMBER in fiche\.md: a\.ts:31/);
});
