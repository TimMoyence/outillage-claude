import assert from "node:assert/strict";
import { test } from "node:test";

import { chantierDEcran } from "./chantier-d-ecran.mjs";

const deux = (image) => [
  { nom: "Registre", image: image("registre"), police: "Sérif étroite", structure: "Liste dense", densite: "Forte" },
  { nom: "Atelier", image: image("atelier"), police: "Linéale large", structure: "Plan libre", densite: "Faible" },
];
const choix = { direction: "Atelier", humain: "Tim, 2027-01-01 : « Atelier »" };
const geler = (champs, avecDirections) => {
  const chantier = chantierDEcran(champs);
  if (avecDirections) chantier.changer(avecDirections(chantier));
  return { chantier, ...chantier.juge("--gel") };
};
const permis = (champs, avecDirections) => {
  const { status, stdout, chantier } = geler(champs, avecDirections);
  assert.equal(status, 0, stdout);
  assert.match(stdout, /ECR-1 frozen/);
  return chantier;
};
const refuse = (attendu, champs, avecDirections) => {
  const { status, stdout } = geler(champs, avecDirections);
  assert.equal(status, 1, stdout);
  assert.match(stdout, attendu);
  assert.doesNotMatch(stdout, /ECR-1 frozen/);
};
const refonte = (changer) => ({ image, poser }) => ({ ecran: "refonte", directions: deux(image), choix, ...changer?.(deux(image), { image, poser }) });
const DIT = /ecran: this lot changes a screen: say nouveau, refonte or correction/;

test("DES-1 · un nouvel écran a ses directions avant le code", () => {
  permis({}, refonte());
  permis({}, (chantier) => ({ ...refonte()(chantier), ecran: "nouveau" }));
  permis({}, refonte(([a, b]) => ({ directions: [a, { ...b, police: a.police, structure: a.structure }] })));
  permis({ ecran: "correction" });
  permis({ fichiers: ["heures.mjs"] });
  permis({ mode: "bug" });
  refuse(DIT, {});
  refuse(DIT, { ecran: "neuf" });
  refuse(DIT, { fichiers: ["heures.mjs", "Absente.vue"] });
});

test("DES-1 · des directions trop peu nombreuses, trop proches ou incomplètes ne gèlent rien", () => {
  refuse(/directions: 1 given, two or three expected/, {}, refonte(([, b]) => ({ directions: [b] })));
  refuse(/directions: 4 given, two or three expected/, {}, refonte(([a, b], { image }) => ({ directions: [a, b, { ...a, nom: "C", image: image("c") }, { ...b, nom: "D", image: image("d") }] })));
  refuse(/directions: 0 given, two or three expected/, { ecran: "nouveau", choix });
  refuse(/Registre and Atelier/, {}, refonte(([a, b]) => ({ directions: [a, { ...a, nom: "Atelier", image: b.image, police: " sérif  ÉTROITE ", densite: "forte" }] })));
  for (const champ of ["police", "structure", "densite"]) refuse(new RegExp(`Atelier: ${champ}`), {}, refonte(([a, b]) => ({ directions: [a, { ...b, [champ]: " " }] })));
});

test("DES-1 · une image absente, fausse ou partagée ne gèle rien", () => {
  refuse(/Atelier: .*absente\.png is not an image/, {}, refonte(([a, b]) => ({ directions: [a, { ...b, image: "absente.png" }] })));
  refuse(/Atelier: .*faux\.png is not an image/, {}, refonte(([a, b], { poser }) => ({ directions: [a, { ...b, image: poser("faux.png", "texte") }] })));
  refuse(/same image/, {}, refonte(([a, b]) => ({ directions: [a, { ...b, image: a.image }] })));
});

test("DES-1 · le choix nomme une direction et cite l'humain", () => {
  refuse(/choix/, {}, refonte(() => ({ choix: undefined })));
  refuse(/choix/, {}, refonte(() => ({ choix: { direction: "Atelier", humain: " " } })));
  refuse(/choix: .*Inconnue/, {}, refonte(() => ({ choix: { ...choix, direction: "Inconnue" } })));
  const { stdout } = geler({}, refonte(([a]) => ({ directions: [a], choix: undefined })));
  assert.match(stdout, /directions: 1 given[\s\S]*choix/);
});

test("DES-1 · un lot déjà gelé n'est plus interrogé au gel, mais l'est avant la clôture", () => {
  const chantier = permis({}, refonte());
  chantier.retirer("registre.png");
  chantier.retirer("atelier.png");
  chantier.ajouterUnCas();
  assert.match(chantier.juge("--gel").stdout, /ECR-2 frozen/);
  const sansEcran = permis({ fichiers: ["heures.mjs"] });
  sansEcran.coder();
  sansEcran.changer({ fichiers: ["heures.mjs", "Fiche.vue"] });
  sansEcran.juge("--vert");
  assert.match(sansEcran.juge().stdout, DIT);
});

test("DES-1 · un lot gelé par une version antérieure garde ses règles", () => {
  const chantier = permis({ ecran: "correction" });
  chantier.vieillir();
  chantier.changer({ ecran: undefined });
  chantier.ajouterUnCas();
  assert.match(chantier.juge("--gel").stdout, /ECR-2 frozen/);
  assert.doesNotMatch(chantier.juge().stdout, /ecran:/);
});
