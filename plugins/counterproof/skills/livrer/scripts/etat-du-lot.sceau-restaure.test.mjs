import assert from "node:assert/strict";
import { test } from "node:test";

import { chantierDEcran, GRILLE_TENUE, TROIS_FORMATS } from "./chantier-d-ecran.mjs";

const scelle = () => {
  const chantier = chantierDEcran({ ecran: "correction" });
  chantier.juge("--gel");
  chantier.coder();
  const montrer = (version) => {
    chantier.poser("Fiche.vue", `<template>${version}</template>`);
    chantier.changer({ captures: chantier.capturer(...TROIS_FORMATS), grille: GRILLE_TENUE });
    return chantier.juge("--grille").status;
  };
  assert.equal(montrer(1), 0);
  return { ...chantier, montrer, clore: () => [chantier.juge("--vert"), chantier.juge("--breaker", "CLEAR")] };
};
const PRET = /^fiche · ready: run --commit/;

test("DES-5 · un écran remis tel qu'il a été scellé garde son sceau", () => {
  const chantier = scelle();
  assert.equal(chantier.montrer(2), 0);
  chantier.poser("Fiche.vue", "<template>3</template>");
  assert.match(chantier.juge("--grille").stdout, /is older than Fiche\.vue/);
  chantier.poser("Fiche.vue", "<template>2</template>");
  const { status, stdout } = chantier.juge("--grille");
  assert.equal(status, 0, stdout);
  assert.match(stdout, /grid already sealed on this state \(round 2\)/);
  chantier.clore();
  assert.match(chantier.juge().stdout, PRET);
});

test("DES-5 · rejouer un test retouché ne demande pas de recapturer l'écran", () => {
  const chantier = scelle();
  chantier.poser("ECR-1.test.mjs", "import { test } from 'node:test';\nimport assert from 'node:assert/strict';\nimport { heures } from './heures.mjs';\ntest('ECR-1', () => assert.deepEqual([heures], [8]));\n");
  assert.equal(chantier.juge("--regel", "ECR-1").status, 0);
  chantier.clore();
  assert.match(chantier.juge().stdout, PRET);
});

test("DES-5 · une capture disparue ou changée de format rompt le sceau", () => {
  const deplacee = scelle();
  const captures = deplacee.capturer(...TROIS_FORMATS);
  deplacee.changer({ captures });
  deplacee.juge("--grille");
  deplacee.changer({ captures: { etroit: [...captures.etroit, ...captures.telephone], telephone: [], ordinateur: captures.ordinateur } });
  deplacee.clore();
  assert.match(deplacee.juge().stdout, /captures\.telephone/);
  const disparue = scelle();
  disparue.retirer("etroit.png");
  disparue.clore();
  assert.match(disparue.juge().stdout, /etroit\.png is not an image/);
});
