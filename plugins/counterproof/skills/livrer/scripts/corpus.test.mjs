import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import { racineDesParseurs } from "./corpus.mjs";

const dossierAvec = (...paquets) => {
  const racine = mkdtempSync(join(tmpdir(), "parseurs-"));
  paquets.forEach((paquet) => mkdirSync(join(racine, "node_modules", paquet), { recursive: true }));
  return racine;
};

test("les parseurs se prennent dans le premier dossier qui porte tree-sitter, les modules globaux avant GitNexus", () => {
  const global = dossierAvec("tree-sitter");
  const gitnexus = dossierAvec("tree-sitter");
  assert.equal(racineDesParseurs([dossierAvec("autre"), global, gitnexus]), global);
});

test("sans tree-sitter nulle part, la panne nomme les paquets MIT à installer", () => {
  assert.throws(
    () => racineDesParseurs([dossierAvec("autre")]),
    /npm install -g tree-sitter tree-sitter-typescript tree-sitter-javascript tree-sitter-python tree-sitter-php/,
  );
});
