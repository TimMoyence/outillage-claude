import assert from "node:assert/strict";
import { test } from "node:test";

import { chantierDEcran, GRILLE_TENUE, TROIS_FORMATS } from "./chantier-d-ecran.mjs";

const gele = () => {
  const chantier = chantierDEcran({ ecran: "correction" });
  chantier.juge("--gel");
  chantier.coder();
  return chantier;
};

test("DES-6 · une image copiée sous un autre nom reste la même image", () => {
  const chantier = gele();
  const captures = chantier.capturer(...TROIS_FORMATS);
  const copier = (format, graine) => ({ ...captures, [format]: [chantier.image(`${format}-copie`, graine)], telephone: [chantier.image("modele", graine)] });
  chantier.changer({ captures: copier("etroit", "x"), grille: GRILLE_TENUE });
  const { status, stdout } = chantier.juge("--grille");
  assert.equal(status, 1);
  assert.match(stdout, /same capture/);
  chantier.changer({ captures: { ...captures, telephone: [chantier.image("a", "x"), chantier.image("b", "x")] } });
  assert.equal(chantier.juge("--grille").status, 0);
});

test("DES-6 · deux directions ne partagent pas une image copiée", () => {
  const chantier = chantierDEcran({ ecran: "refonte", choix: { direction: "A", humain: "Tim, 2027-01-01 : « A »" } });
  const direction = (nom) => ({ nom, image: chantier.image(nom, "x"), police: nom, structure: nom, densite: nom });
  chantier.changer({ directions: [direction("A"), direction("B")] });
  const { status, stdout } = chantier.juge("--gel");
  assert.equal(status, 1);
  assert.match(stdout, /same image/);
});

test("DES-6 · un lot d'avant la grille garde la comparaison par chemin", () => {
  const chantier = gele();
  chantier.vieillir();
  chantier.changer({ captures: { telephone: [chantier.image("a", "x")], ordinateur: [chantier.image("b", "x")] } });
  assert.doesNotMatch(chantier.juge().stdout, /same capture/);
});
