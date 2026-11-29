import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const SCRIPT = fileURLToPath(new URL("./formes.mjs", import.meta.url));

const depot = (base, lot) => {
  const racine = realpathSync(mkdtempSync(join(tmpdir(), "formes-")));
  const ecrire = (fichiers) =>
    Object.entries(fichiers).forEach(([chemin, contenu]) => {
      mkdirSync(dirname(join(racine, chemin)), { recursive: true });
      writeFileSync(join(racine, chemin), contenu);
    });
  spawnSync("git", ["init", "-q", racine]);
  ecrire(base);
  spawnSync("git", ["-C", racine, "add", "-A"]);
  spawnSync("git", ["-C", racine, "-c", "user.name=t", "-c", "user.email=t@exemple.invalid", "commit", "-q", "-m", "base"]);
  ecrire(lot);
  return racine;
};

const formes = (racine, ...args) => spawnSync(process.execPath, [SCRIPT, "HEAD", ...args], { cwd: racine, encoding: "utf8" });

const REMISE_TS = `export function remiseAccordee(prixCatalogue: number, prixFacture: number): number | null {
  if (prixCatalogue === 0) return null;
  const ecart = prixCatalogue - prixFacture;
  return Math.round((ecart / prixCatalogue) * 1000) / 10;
}
`;
const MARGE_TS = `export const tauxDeMarge = (chiffreDAffaires: number, achats: number) => {
  if (chiffreDAffaires === 0) return null;
  const marge = chiffreDAffaires - achats;
  return Math.round((marge / chiffreDAffaires) * 1000) / 10;
};
`;
const REMISE_PY = `def remise_accordee(prix_catalogue, prix_facture):
    if prix_catalogue == 0:
        return None
    ecart = prix_catalogue - prix_facture
    return round((ecart / prix_catalogue) * 1000) / 10
`;
const MARGE_PY = `def taux_de_marge(chiffre, achats):
    if chiffre == 0:
        return None
    marge = chiffre - achats
    return round((marge / chiffre) * 1000) / 10
`;
const REMISE_PHP = `<?php
function remiseAccordee($prixCatalogue, $prixFacture) {
    if ($prixCatalogue === 0) { return null; }
    $ecart = $prixCatalogue - $prixFacture;
    return round(($ecart / $prixCatalogue) * 1000) / 10;
}
`;
const MARGE_PHP = `<?php
function tauxDeMarge($chiffre, $achats) {
    if ($chiffre === 0) { return null; }
    $marge = $chiffre - $achats;
    return round(($marge / $chiffre) * 1000) / 10;
}
`;

test("un calcul du lot qui reprend sous d'autres noms la forme d'un calcul existant se signale, en TypeScript, Python et PHP", () => {
  for (const [base, lot, extension] of [
    [REMISE_TS, MARGE_TS, "ts"],
    [REMISE_PY, MARGE_PY, "py"],
    [REMISE_PHP, MARGE_PHP, "php"],
  ]) {
    const racine = depot({ [`src/remise.${extension}`]: base }, { [`src/marge.${extension}`]: lot });
    const sortie = formes(racine);
    assert.equal(sortie.status, 1, `${extension} : ${sortie.stdout}${sortie.stderr}`);
    assert.match(sortie.stdout, new RegExp(`src/remise\\.${extension}:\\d+`), extension);
    assert.match(sortie.stdout, new RegExp(`src/marge\\.${extension}:\\d+`), extension);
    assert.match(sortie.stdout, /^FORMES=1 groupe\(s\) qui touchent le lot/m, extension);
  }
});

test("une méthode ou une constante métier différente sépare deux formes", () => {
  const calcul = (methode, constante) => `export const part = (a: Decimal, b: Decimal, c: Decimal) => {
  const total = a.${methode}(b).dividedBy(c);
  return total.times(${constante}).toDecimalPlaces(2).toNumber();
};
`;
  const memeForme = depot({ "src/a.ts": calcul("plus", "CENT") }, { "src/b.ts": calcul("plus", "CENT").replace("part", "quota") });
  assert.equal(formes(memeForme).status, 1);
  for (const [methode, constante] of [
    ["minus", "CENT"],
    ["plus", "MILLE"],
  ]) {
    const racine = depot({ "src/a.ts": calcul("plus", "CENT") }, { "src/b.ts": calcul(methode, constante) });
    const sortie = formes(racine);
    assert.equal(sortie.status, 0, `${methode} ${constante} : ${sortie.stdout}`);
    assert.match(sortie.stdout, /^FORMES=0 groupe\(s\) qui touchent le lot/m);
  }
});

test("un calcul recopié en ligne sur les champs d'un objet reprend la forme de la fonction qui le porte déjà", () => {
  const fonction = "export const partEnPourCent = (part: number, total: number) => (total === 0 ? 0 : Math.round((part / total) * 100));\n";
  const enLigne = (facteur) => `export const ligne = (r: Ligne) => ({ nom: r.nom, taux: r.total === 0 ? 0 : Math.round((r.payes / r.total) * ${facteur}) });\n`;
  const recopie = depot({ "src/calculs.ts": fonction }, { "src/ecran.ts": enLigne(100) });
  const sortie = formes(recopie);
  assert.equal(sortie.status, 1, sortie.stdout);
  assert.match(sortie.stdout, /src\/calculs\.ts:1-1\n {2}src\/ecran\.ts:1-1 {2}\(lot\)/);
  assert.equal(formes(depot({ "src/calculs.ts": fonction }, { "src/ecran.ts": enLigne(1000) })).status, 0);
});

test("une forme répétée hors du lot ne se rapporte pas", () => {
  const racine = depot({ "src/remise.ts": REMISE_TS, "src/autre.ts": REMISE_TS.replace("remiseAccordee", "autre") }, { "src/neuf.ts": "export const neuf = 1;\n" });
  const sortie = formes(racine);
  assert.equal(sortie.status, 0, sortie.stdout);
  assert.match(sortie.stdout, /^FORMES=0 groupe\(s\) qui touchent le lot · 3 fichier\(s\) lu\(s\)/m);
});

test("une fonction en double se rapporte une fois, sans chacune de ses expressions", () => {
  const racine = depot({ "src/remise.ts": REMISE_TS }, { "src/marge.ts": MARGE_TS });
  const sortie = formes(racine);
  assert.equal(sortie.stdout.match(/^forme de /gm)?.length, 1, sortie.stdout);
});

test("deux écrans aux balises différentes ne sont pas une forme, les mêmes balises sous d'autres noms en sont une", () => {
  const ecran = (nom, [a, b, c]) => `export function ${nom}({ titre, detail }: Props) {
  if (!titre) return null;
  return (
    <${a} className="bloc">
      <${b} className="titre">{titre}</${b}>
      <${c} className="detail">{detail}</${c}>
    </${a}>
  );
}
`;
  const differentes = depot({ "src/A.tsx": ecran("A", ["div", "div", "div"]) }, { "src/B.tsx": ecran("B", ["div", "span", "span"]) });
  assert.equal(formes(differentes).status, 0, formes(differentes).stdout);
  const memes = depot({ "src/A.tsx": ecran("A", ["div", "div", "div"]) }, { "src/B.tsx": ecran("B", ["div", "div", "div"]) });
  assert.equal(formes(memes).status, 1);
});

test("des lignes de données qui se répètent sans calcul ni condition ne sont pas une forme", () => {
  const ligne = (nom) => `  Cas(True, fichiers={"charte": json_des({"classes": [{"id": "${nom}"}]})}, pages={"/": (200, {}, "e-con"), "/qui/": (200, {}, "")}),\n`;
  const racine = depot({ "outils/cas.py": `CAS = [\n${ligne("g-1")}]\n` }, { "outils/autres.py": `AUTRES = [\n${ligne("g-2")}${ligne("g-3")}]\n` });
  const sortie = formes(racine);
  assert.equal(sortie.status, 0, sortie.stdout);
});

test("un fichier de test, de faux ou de fixture du lot ne compte pas comme une duplication de production", () => {
  const racine = depot(
    { "src/remise.ts": REMISE_TS },
    { "src/marge.test.ts": MARGE_TS, "test/marge.ts": MARGE_TS, "src/marge.fakes.ts": MARGE_TS, "src/marge.fixtures.ts": MARGE_TS },
  );
  const sortie = formes(racine);
  assert.equal(sortie.status, 0, sortie.stdout);
  writeFileSync(join(racine, "src/marge.ts"), MARGE_TS);
  assert.equal(formes(racine).status, 1);
});
