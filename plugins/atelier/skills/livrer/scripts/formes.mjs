#!/usr/bin/env node
import { createHash } from "node:crypto";

import { arbreDe, argumentsDuDiff, codeDeProduction, fichiersSuivis, langues, lotDu } from "./corpus.mjs";

const MIN_FEUILLES = 20;
const MIN_DU_CORPS = 12;
const IGNORES = new Set(["comment", "type_annotation", "type_arguments", "type_parameters", "interface_declaration", "type_alias_declaration", "decorator"]);
const TEXTE = /string|template|encapsed|heredoc|nowdoc/;
const NOMBRE = /number|integer|float/;
const REGEX = /^regex/;
const NOMMEE_PAR = /^(?:variable_declarator|assignment)$/;
const ACCES_A_UN_MEMBRE = /member|attribute|scoped|field/;
const BALISE = /^jsx_(?:opening|closing|self_closing)_element$/;
const CONSTANTE = /^[A-Z][A-Z0-9_]+$/;
const CALCULS = new Set(["+", "-", "*", "/", "%", "**", "<", ">", "<=", ">=", "==", "===", "!=", "!==", "&&", "||", "??", "!", "?", "and", "or", "not", "if", "elif", "else", "return", "for", "while"]);

const CHAINE_DE_CHAMPS = /^[\w$]+(?:\s*(?:\??\.|->|::)\s*[\w$]+)*$/;

const memeNoeud = (a, b) => a?.startIndex === b.startIndex && a?.endIndex === b.endIndex && a?.type === b.type;

const appele = (noeud) => [noeud.parent?.childForFieldName("function"), noeud.parent?.childForFieldName("constructor")].some((appel) => memeNoeud(appel, noeud));

const operande = (noeud) =>
  noeud.isNamed &&
  ACCES_A_UN_MEMBRE.test(noeud.type) &&
  !BALISE.test(noeud.parent?.type ?? "") &&
  !appele(noeud) &&
  CHAINE_DE_CHAMPS.test(noeud.text) &&
  !noeud.text.match(/[\w$]+/g).some((nom) => CONSTANTE.test(nom));

const feuille = (noeud) => {
  if (!noeud.isNamed) return noeud.type;
  if (NOMBRE.test(noeud.type) || CONSTANTE.test(noeud.text) || noeud.type === "property_identifier" || noeud.type === "field_identifier") return noeud.text;
  const { parent } = noeud;
  if (parent && BALISE.test(parent.type)) return noeud.text;
  return parent && ACCES_A_UN_MEMBRE.test(parent.type) && !memeNoeud(parent.firstNamedChild, noeud) ? noeud.text : "_";
};

const sansParentheses = (noeud) => (noeud?.type === "parenthesized_expression" ? sansParentheses(noeud.firstNamedChild) : noeud);

const corpsDe = (noeud) => {
  const corps = noeud.childForFieldName("body");
  const nommee = noeud.childForFieldName("name") !== null || NOMMEE_PAR.test(noeud.parent?.type ?? "");
  if (!corps || !nommee || !(noeud.childForFieldName("parameters") ?? noeud.childForFieldName("parameter"))) return null;
  if (!/block|compound/.test(corps.type)) return sansParentheses(corps);
  const instructions = corps.namedChildren.filter((enfant) => enfant.type !== "comment");
  return instructions.length === 1 && instructions[0].type === "return_statement" ? sansParentheses(instructions[0].firstNamedChild) : null;
};

const cleDu = (noeud) => `${noeud.startIndex}:${noeud.endIndex}:${noeud.type}`;

const empreinteDe = (noeud, enfants, champ) =>
  createHash("sha1")
    .update(`${noeud.type}(${enfants.map((enfant) => enfant[champ]).join(",")})`)
    .digest("base64");

const formesDu = (arbre, fichier, minimum, formes) => {
  const corps = new Set();
  const ranger = (cle, noeud, feuilles, estUnCorps) => {
    const lieux = formes.get(cle) ?? [];
    lieux.push({ fichier, debut: noeud.startIndex, fin: noeud.endIndex, ligne: noeud.startPosition.row + 1, derniere: noeud.endPosition.row + 1, feuilles, corps: estUnCorps });
    formes.set(cle, lieux);
  };
  const parcourir = (noeud) => {
    if (IGNORES.has(noeud.type)) return null;
    if (noeud.isNamed && TEXTE.test(noeud.type)) return { empreinte: '"s"', ouverte: JSON.stringify(noeud.text), feuilles: 1, ouvertes: 1, calculs: 0, champs: 0 };
    if (noeud.childCount === 0) {
      const empreinte = feuille(noeud);
      return { empreinte, ouverte: REGEX.test(noeud.type) || appele(noeud) ? noeud.text : empreinte, feuilles: 1, ouvertes: 1, calculs: !noeud.isNamed && CALCULS.has(noeud.type) ? 1 : 0, champs: 0 };
    }
    const sonCorps = corpsDe(noeud);
    if (sonCorps) corps.add(cleDu(sonCorps));
    const enfants = noeud.children.map(parcourir).filter(Boolean);
    const somme = (champ) => enfants.reduce((total, enfant) => total + enfant[champ], 0);
    const [feuilles, calculs] = [somme("feuilles"), somme("calculs")];
    const empreinte = empreinteDe(noeud, enfants, "empreinte");
    const [ouverte, ouvertes, champs] = operande(noeud) ? ["_", 1, 1] : [empreinteDe(noeud, enfants, "ouverte"), somme("ouvertes"), somme("champs")];
    if (calculs > 0 && noeud.isNamed && noeud.parent) {
      const calculPur = corps.has(cleDu(noeud)) && champs === 0;
      if (feuilles >= minimum) ranger(`forme:${empreinte}`, noeud, feuilles, calculPur);
      if (ouvertes >= MIN_DU_CORPS) ranger(`corps:${ouverte}`, noeud, ouvertes, calculPur);
    }
    return { empreinte, ouverte, feuilles, ouvertes, calculs, champs };
  };
  parcourir(arbre.rootNode);
};

const contient = (grand, petit) => grand.fichier === petit.fichier && grand.debut <= petit.debut && petit.fin <= grand.fin;

const groupesDuLot = (formes, lot) => {
  const candidats = [...formes.entries()]
    .filter(([cle, lieux]) => lieux.length > 1 && lieux.some(({ fichier }) => lot.has(fichier)) && (cle.startsWith("forme:") || lieux.some((lieu) => lieu.corps)))
    .map(([, lieux]) => lieux)
    .sort((a, b) => b[0].feuilles - a[0].feuilles);
  return candidats.reduce(
    (gardes, lieux) => (lieux.every((petit) => gardes.some((garde) => garde.some((grand) => contient(grand, petit)))) ? gardes : [...gardes, lieux]),
    [],
  );
};

const { base, chemins, option } = argumentsDuDiff(process.argv.slice(2));
const minimum = Number(option("min") ?? MIN_FEUILLES);
const { Parser, parExtension } = langues();
const corpus = codeDeProduction(fichiersSuivis(chemins), parExtension);
const lot = lotDu(base, chemins);
const parseur = new Parser();
const formes = new Map();
const illisibles = [];
for (const fichier of corpus) {
  try {
    formesDu(arbreDe(parseur, parExtension, fichier), fichier, minimum, formes);
  } catch {
    illisibles.push(fichier);
  }
}
const groupes = groupesDuLot(formes, lot);
for (const lieux of groupes) {
  process.stdout.write(`forme de ${lieux[0].feuilles} feuilles · ${lieux.length} lieux\n`);
  const existantsDabord = lieux.toSorted((a, b) => Number(lot.has(a.fichier)) - Number(lot.has(b.fichier)) || a.fichier.localeCompare(b.fichier) || a.debut - b.debut);
  for (const { fichier, ligne, derniere } of existantsDabord) process.stdout.write(`  ${fichier}:${ligne}-${derniere}${lot.has(fichier) ? "  (lot)" : ""}\n`);
}
process.stdout.write(
  `FORMES=${groupes.length} groupe(s) qui touchent le lot · ${corpus.length - illisibles.length} fichier(s) lu(s)${illisibles.length === 0 ? "" : ` · illisibles : ${illisibles.join(", ")}`}\n`,
);
process.exitCode = groupes.length === 0 ? 0 : 1;
