import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { chantierDEcran } from "./chantier-d-ecran.mjs";

const POINTS = ["recouvrement", "texte-coupe", "hors-cadre", "zone-vide", "contraste", "hierarchie", "alignement", "espacement", "typographie", "etats", "cible-tactile", "direction-tenue"];
const TROIS = ["etroit", "telephone", "ordinateur"];
const oui = (changer = {}) => ({ ...Object.fromEntries(POINTS.map((point) => [point, "oui"])), ...changer });
const PRET = /^fiche · ready: run --commit/;

const vert = (champs) => {
  const chantier = chantierDEcran({ ecran: "correction", ...champs });
  assert.match(chantier.juge("--gel").stdout, /ECR-1 frozen/);
  chantier.coder();
  chantier.juge("--vert");
  return { ...chantier, clore: () => [chantier.juge("--vert"), chantier.juge("--breaker", "CLEAR")], retoucher: (contenu) => chantier.poser("Fiche.vue", contenu) };
};
const scelle = (grille = oui()) => {
  const chantier = vert();
  chantier.changer({ captures: chantier.capturer(...TROIS), grille });
  return { chantier, sceau: chantier.juge("--grille") };
};

test("DES-2 · la grille de finition garde l'écran", () => {
  for (const grille of [oui(), oui({ contraste: "non : le gris du pied reste à 3,9:1, choix de la marque" })]) {
    const { chantier, sceau } = scelle(grille);
    assert.equal(sceau.status, 0, sceau.stdout);
    chantier.clore();
    assert.match(chantier.juge().stdout, PRET);
    assert.equal(chantier.juge("--commit").status, 0);
  }
});

test("DES-2 · la grille a ses douze points, dans l'ordre", () => {
  const points = JSON.parse(readFileSync(new URL("../../design/references/grille.json", import.meta.url), "utf8"));
  assert.deepEqual(points.map(({ point }) => point), POINTS);
});

test("DES-2 · un point absent ou sans raison, un format absent ou partagé ne se scelle pas", () => {
  const { contraste: _sans, ...onze } = oui();
  for (const [grille, attendu] of [
    [onze, /grille: contraste missing/],
    [oui({ contraste: "non" }), /grille: contraste/],
    [oui({ contraste: "non : " }), /grille: contraste/],
    [oui({ contraste: "peut-être" }), /grille: contraste/],
  ]) {
    const { chantier, sceau } = scelle(grille);
    assert.equal(sceau.status, 1);
    assert.match(sceau.stdout, attendu);
    assert.match(chantier.juge().stdout, attendu);
  }
  const deuxFormats = vert();
  deuxFormats.changer({ captures: deuxFormats.capturer("telephone", "ordinateur"), grille: oui() });
  assert.match(deuxFormats.juge("--grille").stdout, /captures\.etroit/);
  const partagee = vert();
  const captures = partagee.capturer("telephone", "ordinateur");
  partagee.changer({ captures: { ...captures, etroit: captures.telephone }, grille: oui() });
  assert.match(partagee.juge("--grille").stdout, /same capture/);
});

test("DES-2 · un écran, une capture ou une grille changés redemandent --grille", () => {
  const jamais = vert();
  jamais.changer({ captures: jamais.capturer(...TROIS), grille: oui() });
  assert.match(jamais.juge().stdout, /--grille/);
  for (const changer of [
    (chantier) => chantier.changer({ captures: chantier.capturer(...TROIS) }),
    (chantier) => chantier.changer({ grille: oui({ etats: "non : aucun état vide" }) }),
    (chantier) => {
      chantier.retoucher("<template>2</template>");
      chantier.changer({ captures: chantier.capturer(...TROIS) });
    },
  ]) {
    const { chantier } = scelle();
    changer(chantier);
    chantier.clore();
    assert.match(chantier.juge().stdout, /--grille/);
    assert.equal(chantier.juge("--commit").status, 1);
  }
});

test("DES-2 · deux tours au plus entre deux verdicts du breaker", () => {
  for (const verdict of ["COUNTEREXAMPLE", "CLEAR"]) {
    const { chantier } = scelle();
    const tour = (version) => {
      chantier.retoucher(`<template>${version}</template>`);
      chantier.changer({ captures: chantier.capturer(...TROIS), tours: 0 });
      return chantier.juge("--grille").status;
    };
    assert.equal(chantier.juge("--grille").status, 0);
    assert.equal(tour(2), 0);
    assert.equal(chantier.juge("--grille").status, 0);
    assert.equal(tour(3), 1);
    chantier.juge("--vert");
    assert.equal(chantier.juge("--breaker", verdict).status, 0);
    assert.equal(tour(4), 0);
  }
});

test("DES-2 · un sceau refusé ne compte pas de tour", () => {
  const chantier = vert();
  for (let essai = 0; essai < 3; essai += 1) {
    chantier.changer({ captures: chantier.capturer(...TROIS), grille: {} });
    assert.equal(chantier.juge("--grille").status, 1);
  }
  chantier.changer({ grille: oui() });
  assert.equal(chantier.juge("--grille").status, 0);
});

test("DES-2 · un lot sans écran, qui en supprime un, ou d'avant cette version n'a pas de grille", () => {
  const sans = vert({ fichiers: ["heures.mjs"] });
  sans.clore();
  assert.match(sans.juge().stdout, PRET);
  const supprime = vert();
  supprime.retirer("Fiche.vue");
  supprime.clore();
  assert.match(supprime.juge().stdout, PRET);
  const ancien = vert();
  ancien.vieillir();
  ancien.changer({ captures: ancien.capturer("telephone", "ordinateur") });
  ancien.clore();
  assert.match(ancien.juge().stdout, PRET);
});
