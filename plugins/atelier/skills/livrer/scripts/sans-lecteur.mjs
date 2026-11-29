#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";

import { HORS_PRODUCTION, arbreDe, argumentsDuDiff, codeDeProduction, fichiersSuivis, langues, lotDu } from "./corpus.mjs";

const CONVENTIONS = new Set([
  "GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS",
  "metadata", "generateMetadata", "generateStaticParams", "generateViewport", "viewport",
  "dynamic", "dynamicParams", "revalidate", "runtime", "preferredRegion", "maxDuration", "config", "middleware",
  "loader", "action", "meta", "links", "headers", "handle",
]);
const APPELE_PAR_SON_NOM = /^_?civicrm_api3_/;
const OUTIL_DE_TEST = /(?:from|require\()\s*["'](?:node:assert|node:test|assert|vitest|jest|@jest\/|@testing-library\/|@playwright\/test|chai|sinon)|^\s*(?:import|from)\s+(?:pytest|unittest)\b|PHPUnit\\/m;
const DECLARATIONS = /^(?:function_declaration|generator_function_declaration|class_declaration|abstract_class_declaration|interface_declaration|type_alias_declaration|enum_declaration|function_definition|class_definition|class_declaration|interface_declaration|trait_declaration|enum_declaration)$/;
const MOT = /[A-Za-z_$][\w$]*/g;
const TAILLE_LUE = 2 * 1024 * 1024;

const nomsDe = (declaration) => {
  if (DECLARATIONS.test(declaration.type)) return [declaration.childForFieldName("name")].filter(Boolean);
  if (/^(?:lexical|variable)_declaration$/.test(declaration.type))
    return declaration.namedChildren.filter((enfant) => enfant.type === "variable_declarator").map((enfant) => enfant.childForFieldName("name")).filter((nom) => nom?.type === "identifier");
  return [];
};

const definitionsDe = (racine, fichier) => {
  const exportees = /\.[cm]?[jt]sx?$/.test(fichier);
  const sommets = racine.namedChildren.flatMap((noeud) =>
    noeud.type === "namespace_definition" ? (noeud.childForFieldName("body")?.namedChildren ?? []) : [noeud],
  );
  const declarationDe = (noeud) => {
    if (!exportees) return noeud.type === "decorated_definition" ? noeud.childForFieldName("definition") : noeud;
    return noeud.type === "export_statement" && !noeud.children.some((enfant) => enfant.type === "default") ? noeud.childForFieldName("declaration") : null;
  };
  return sommets
    .flatMap((noeud) => {
      const declaration = declarationDe(noeud);
      return declaration ? nomsDe(declaration).map((nom) => ({ nom: nom.text, debut: noeud.startPosition.row + 1, fin: noeud.endPosition.row + 1 })) : [];
    })
    .filter(({ nom }) => !(exportees && CONVENTIONS.has(nom)) && !APPELE_PAR_SON_NOM.test(nom));
};

const lignesAjoutees = (diff) => {
  const parFichier = new Map();
  let fichier = null;
  for (const ligne of diff.split("\n")) {
    if (ligne.startsWith("+++ ")) fichier = ligne === "+++ /dev/null" ? null : ligne.slice(6);
    const plage = ligne.match(/^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/);
    if (plage && fichier !== null) {
      const [debut, nombre] = [Number(plage[1]), plage[2] === undefined ? 1 : Number(plage[2])];
      if (nombre > 0) parFichier.set(fichier, [...(parFichier.get(fichier) ?? []), [debut, debut + nombre - 1]]);
    }
  }
  return parFichier;
};

const motsRetires = (diff) =>
  new Set(
    diff
      .split("\n")
      .filter((ligne) => ligne.startsWith("-") && !ligne.startsWith("---"))
      .flatMap((ligne) => ligne.match(MOT) ?? []),
  );

const texteLisible = (fichier) => {
  if (!existsSync(fichier) || statSync(fichier).size > TAILLE_LUE) return null;
  const texte = readFileSync(fichier, "utf8");
  return texte.slice(0, 8000).includes("\0") ? null : texte;
};

const { base, chemins } = argumentsDuDiff(process.argv.slice(2));
const { Parser, parExtension } = langues();
const suivis = fichiersSuivis(chemins);
const lot = lotDu(base, chemins);
const diff = execFileSync("git", ["diff", "-U0", "--no-color", "--no-ext-diff", base, "--", ...chemins], { encoding: "utf8", maxBuffer: 1 << 30 });
const ajoutees = lignesAjoutees(diff);
const retires = motsRetires(diff);
const nonSuivis = new Set(execFileSync("git", ["ls-files", "--others", "--exclude-standard", "-z", "--", ...chemins], { encoding: "utf8" }).split("\0").filter(Boolean));
const parseur = new Parser();
const candidats = [];
const illisibles = [];
for (const fichier of codeDeProduction(suivis, parExtension)) {
  let definitions;
  try {
    definitions = definitionsDe(arbreDe(parseur, parExtension, fichier).rootNode, fichier);
  } catch {
    illisibles.push(fichier);
    continue;
  }
  const plages = ajoutees.get(fichier) ?? [];
  const touchee = ({ debut, fin }) => nonSuivis.has(fichier) || plages.some(([a, b]) => a <= fin && debut <= b);
  for (const definition of definitions) if ((lot.has(fichier) && touchee(definition)) || retires.has(definition.nom)) candidats.push({ ...definition, fichier });
}
const cherches = new Set(candidats.map(({ nom }) => nom));
const lecteurs = new Map([...cherches].map((nom) => [nom, { production: new Set(), tests: new Set(), occurrences: new Map() }]));
for (const fichier of suivis) {
  const texte = texteLisible(fichier);
  if (texte === null) continue;
  for (const mot of texte.match(MOT) ?? []) {
    const lus = lecteurs.get(mot);
    if (lus === undefined) continue;
    (HORS_PRODUCTION.test(fichier) ? lus.tests : lus.production).add(fichier);
    lus.occurrences.set(fichier, (lus.occurrences.get(fichier) ?? 0) + 1);
  }
}
const AUCUN_LECTEUR = "no reader";
const verdictDe = ({ nom, fichier }) => {
  const { production, tests, occurrences } = lecteurs.get(nom);
  if ([...production].some((autre) => autre !== fichier) || (occurrences.get(fichier) ?? 0) > 1) return null;
  return tests.size > 0 ? "read only by tests" : AUCUN_LECTEUR;
};
const outilDeTest = (fichier) => OUTIL_DE_TEST.test(texteLisible(fichier) ?? "");
const orphelins = candidats
  .map((candidat) => ({ ...candidat, verdict: verdictDe(candidat) }))
  .filter(({ fichier, verdict }) => verdict === AUCUN_LECTEUR || (verdict !== null && !outilDeTest(fichier)));
if (orphelins.length > 0) process.stdout.write("without a reader:\n");
for (const { nom, fichier, debut, verdict } of orphelins) process.stdout.write(`  ${nom}  ${fichier}:${debut}  ${verdict}\n`);
process.stdout.write(
  `SANS_LECTEUR=${orphelins.length} name(s) · ${candidats.length} name(s) judged · ${suivis.length} file(s) read${illisibles.length === 0 ? "" : ` · unreadable: ${illisibles.join(", ")}`}\n`,
);
process.exitCode = orphelins.length === 0 ? 0 : 1;
