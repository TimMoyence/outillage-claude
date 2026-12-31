import assert from "node:assert/strict";
import { mkdtempSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import { griefsDesCaptures } from "./etat-du-lot.mjs";

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1]);
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1]);

const chantier = (fichier = "Fiche.vue") => {
  const racine = mkdtempSync(join(tmpdir(), "captures-"));
  const poser = (nom, contenu, secondes) => {
    const chemin = join(racine, nom);
    writeFileSync(chemin, contenu);
    utimesSync(chemin, secondes, secondes);
    return chemin;
  };
  poser(fichier, "x", 1000);
  const telephone = poser("telephone.png", PNG, 2000);
  const ordinateur = poser("ordinateur.jpg", JPEG, 2000);
  return { racine, poser, telephone, ordinateur, griefs: (captures, fichiers = [fichier]) => griefsDesCaptures({ fichiers, captures }, racine) };
};

test("un lot qui change un écran demande une capture téléphone et une capture ordinateur", () => {
  for (const ecran of ["Fiche.vue", "Fiche.tsx", "fiche.component.ts", "fiche.scss", "fiche.html"]) {
    const { griefs, telephone, ordinateur } = chantier(ecran);
    assert.match(griefs(undefined).join("; "), /captures\.telephone.*captures\.ordinateur/);
    assert.match(griefs({ telephone: [telephone] }).join("; "), /^(?!.*captures\.telephone).*captures\.ordinateur/);
    assert.deepEqual(griefs({ telephone: [telephone], ordinateur: [ordinateur] }), []);
  }
});

test("un lot sans écran, ou qui ne fait que supprimer un écran, n'en demande pas", () => {
  const { griefs } = chantier();
  assert.deepEqual(griefs(undefined, ["heures.mjs", "heures.service.ts"]), []);
  assert.deepEqual(griefs(undefined, ["Supprime.vue"]), []);
  assert.deepEqual(griefs(undefined, []), []);
});

test("une capture absente, qui n'est pas une image, partagée ou plus vieille que l'écran ne compte pas", () => {
  const { griefs, poser, telephone, ordinateur } = chantier();
  assert.match(griefs({ telephone: ["/absente.png"], ordinateur: [ordinateur] }).join(), /absente\.png.*not an image/);
  assert.match(griefs({ telephone: [poser("texte.png", "texte", 2000)], ordinateur: [ordinateur] }).join(), /texte\.png.*not an image/);
  assert.match(griefs({ telephone: [telephone], ordinateur: [telephone] }).join(), /same capture/);
  assert.match(griefs({ telephone: [poser("vieille.png", PNG, 500)], ordinateur: [ordinateur] }).join(), /vieille\.png.*older than Fiche\.vue/);
});
