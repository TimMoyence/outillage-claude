import assert from "node:assert/strict";
import { test } from "node:test";

import { chantierDEcran, GRILLE_TENUE, TROIS_FORMATS } from "./chantier-d-ecran.mjs";

const gele = () => {
  const chantier = chantierDEcran({ ecran: "correction" });
  chantier.juge("--gel");
  return chantier;
};

test("DES-4 · un champ d'écran mal rempli est un grief, jamais une exception", () => {
  for (const fausse of [{ etat: "vide", image: "etroit.png" }, null, 3]) {
    const chantier = gele();
    chantier.changer({ captures: { ...chantier.capturer(...TROIS_FORMATS), etroit: [fausse] }, grille: GRILLE_TENUE });
    for (const options of [[], ["--grille"]]) {
      const { status, stdout } = chantier.juge(...options);
      assert.equal(status, 1);
      assert.match(stdout, /captures\.etroit.*is not an image/, JSON.stringify(fausse));
    }
  }
  const seule = gele();
  const captures = seule.capturer(...TROIS_FORMATS);
  seule.changer({ captures: { ...captures, etroit: captures.etroit[0] }, grille: GRILLE_TENUE });
  assert.equal(seule.juge("--grille").status, 0);
});

test("DES-4 · des directions qui ne sont pas une liste comptent pour zéro", () => {
  for (const [directions, attendu] of [
    [{ Atelier: { police: "a" } }, /directions: 0 given, two or three expected/],
    ["Atelier, Registre", /directions: 0 given, two or three expected/],
    [[null, null], /direction 1: nom is empty[\s\S]*direction 2: police is empty/],
  ]) {
    const { status, stdout } = chantierDEcran({ ecran: "refonte", directions }).juge("--gel");
    assert.equal(status, 1);
    assert.match(stdout, attendu);
    assert.doesNotMatch(stdout, /undefined/);
  }
});

test("DES-4 · --grille avant le premier gel dit de geler", () => {
  assert.match(chantierDEcran({ ecran: "correction" }).juge("--grille").stdout, /--gel first/);
});
