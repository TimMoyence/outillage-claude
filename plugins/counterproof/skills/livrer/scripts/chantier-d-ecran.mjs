import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, realpathSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT = fileURLToPath(new URL("./etat-du-lot.mjs", import.meta.url));
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const CONNU_AVANT = ["base", "avant", "cas", "vert", "breaker"];
const { NODE_TEST_CONTEXT: _contexteDuLanceur, ...HORS_DU_LANCEUR } = process.env;

const testDuCas = (rang) =>
  `import { test } from 'node:test';\nimport assert from 'node:assert/strict';\nimport { heures } from './heures.mjs';\ntest('ECR-${rang}', () => assert.equal(heures, 8));\n`;
const casDe = (rang) => ({ id: `ECR-${rang}`, regle: "Rend 8.", exemples: ["rien → 8"], contre_exemples: ["rien → jamais 10"], test: `ECR-${rang}.test.mjs :: ECR-${rang}`, etat: "todo" });

const POINTS = ["recouvrement", "texte-coupe", "hors-cadre", "zone-vide", "contraste", "hierarchie", "alignement", "espacement", "typographie", "etats", "cible-tactile", "direction-tenue"];
export const GRILLE_TENUE = Object.fromEntries(POINTS.map((point) => [point, "oui"]));
export const TROIS_FORMATS = ["etroit", "telephone", "ordinateur"];

export const chantierDEcran = (champs = {}) => {
  const racine = realpathSync(mkdtempSync(join(tmpdir(), "ecran-")));
  const tasklist = join(dirname(racine), `${basename(racine)}-fiche.tasklist.json`);
  const etatDuJuge = join(`${tasklist}.juge`, "etat.json");
  let instant = Date.now() / 1000 - 100_000;
  const poser = (nom, contenu) => {
    const chemin = join(racine, nom);
    instant += 10;
    writeFileSync(chemin, contenu);
    utimesSync(chemin, instant, instant);
    return chemin;
  };
  const image = (nom, graine = nom) => poser(`${nom}.png`, Buffer.concat([PNG, Buffer.from(graine)]));
  const lire = () => JSON.parse(readFileSync(tasklist, "utf8"));
  const changer = (valeurs) => {
    const liste = lire();
    Object.assign(liste.lots[0], valeurs);
    writeFileSync(tasklist, JSON.stringify(liste));
  };
  const juge = (...options) => {
    const { status, stdout } = spawnSync(process.execPath, [SCRIPT, tasklist, ...options], { cwd: racine, encoding: "utf8", env: HORS_DU_LANCEUR });
    return { status, stdout };
  };
  const capturer = (...formats) => Object.fromEntries(formats.map((format) => [format, [image(format, `${format}${instant}`)]]));
  const ajouterUnCas = () => {
    poser("ECR-2.test.mjs", testDuCas(2));
    changer({ cas: [...lire().lots[0].cas, casDe(2)] });
  };
  const vieillir = () => {
    const etat = JSON.parse(readFileSync(etatDuJuge, "utf8"));
    etat.lots.fiche = Object.fromEntries(Object.entries(etat.lots.fiche).filter(([champ]) => CONNU_AVANT.includes(champ)));
    writeFileSync(etatDuJuge, JSON.stringify(etat));
  };
  poser("heures.mjs", "export const heures = 10;\n");
  poser("Fiche.vue", "<template>1</template>");
  poser("ECR-1.test.mjs", testDuCas(1));
  writeFileSync(
    tasklist,
    JSON.stringify({
      objectif: "La fiche dit les heures.",
      fini_quand: "Elle dit 8.",
      cadrage: { valide: "Tim, 2026-12-15 : « ok »", critique: { status: "CLEAR" } },
      cmd: "node --test {test}",
      lots: [
        {
          lot: "fiche",
          mode: "feature",
          objectif: "La fiche dit 8.",
          fichiers: ["heures.mjs", "Fiche.vue"],
          cas: [casDe(1)],
          audit: { shortstat: "1", duplications: "FORMES=0", jumelles: "aucune", familles: "0", orphelins: "0" },
          ...champs,
        },
      ],
    }),
  );
  return { racine, poser, image, changer, juge, capturer, ajouterUnCas, vieillir, coder: () => poser("heures.mjs", "export const heures = 8;\n"), retirer: (nom) => rmSync(join(racine, nom)) };
};
