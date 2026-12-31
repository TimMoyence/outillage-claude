#!/usr/bin/env node
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { lanceDirectement } from "../../../hooks/lancement.mjs";
import { cheminDe, racineDe } from "../../livrer/scripts/etat-du-lot.mjs";

const ATTENDUS = ["autorise", "refuse"];

const titreDe = (reference) => String(reference ?? "").split(" :: ").slice(1).join(" :: ").trim();

const porteLeCas = (titre, id) => new RegExp(`${id.replace("-", "[-_]")}(?!\\d)`, "i").test(titre);

const griefsDuCas = (cas, carte, racine) => {
  const ecran = carte.ecrans.find(({ id }) => id === cas.ecran);
  const references = [
    ...(carte.roles.includes(cas.role) ? [] : [`unknown role ${cas.role}`]),
    ...(ecran ? [] : [`unknown screen ${cas.ecran}`]),
    ...(!ecran || cas.geste === null || (ecran.gestes ?? []).some(({ id }) => id === cas.geste) ? [] : [`unknown move ${cas.geste} on ${cas.ecran}`]),
    ...(ATTENDUS.includes(cas.attendu) ? [] : [`attendu "${cas.attendu}" instead of ${ATTENDUS.join(" or ")}`]),
  ].map((grief) => `${cas.id}: ${grief}`);
  if (!cas.e2e) return [...references, `${cas.id} without an e2e test`];
  const [chemin, titre] = [cheminDe(cas.e2e), titreDe(cas.e2e)];
  const couverture = !existsSync(join(racine, chemin))
    ? `${chemin} does not exist`
    : !porteLeCas(titre, cas.id)
      ? `the title "${titre}" does not carry ${cas.id}`
      : readFileSync(join(racine, chemin), "utf8").includes(titre)
        ? null
        : `${chemin} does not contain "${titre}"`;
  return [...references, ...(couverture === null ? [] : [`${cas.id}: ${couverture}`])];
};

const griefsDesTrous = (carte) =>
  carte.roles.flatMap((role) =>
    carte.ecrans.flatMap((ecran) => {
      const casDuRole = carte.cas.filter((cas) => cas.role === role && cas.ecran === ecran.id);
      if (casDuRole.some((cas) => cas.geste === null && cas.attendu === "refuse")) return [];
      return (ecran.gestes ?? []).filter((geste) => !casDuRole.some((cas) => cas.geste === geste.id)).map((geste) => `${role} · ${ecran.id} · ${geste.id} without a case`);
    }),
  );

const carteDe = (document) => ({ roles: [], ecrans: [], cas: [], ...document });

export const griefsDeLaCarte = (document, racine) => {
  const carte = carteDe(document);
  if ([carte.roles, carte.ecrans, carte.cas].some((liste) => liste.length === 0)) return ["empty map: no role, no screen, no case"];
  return [...griefsDesTrous(carte), ...carte.cas.flatMap((cas) => griefsDuCas(cas, carte, racine))];
};

if (lanceDirectement(import.meta.url)) {
  const chemin = process.argv[2];
  const carte = carteDe(JSON.parse(readFileSync(chemin, "utf8")));
  const griefs = griefsDeLaCarte(carte, racineDe(carte, chemin, process.cwd()));
  const { cas } = carte;
  const couverts = cas.filter((unCas) => !griefs.some((grief) => grief.startsWith(`${unCas.id}:`) || grief.startsWith(`${unCas.id} `))).length;
  const gestes = carte.ecrans.flatMap((ecran) => ecran.gestes ?? []).length;
  process.stdout.write(
    griefs.length === 0
      ? `COUVERT: ${cas.length}/${cas.length} cases, ${carte.roles.length} roles, ${carte.ecrans.length} screen(s), ${gestes} move(s)\n`
      : `${griefs.join("\n")}\ncoverage: ${couverts}/${cas.length} cases\n`,
  );
  process.exitCode = griefs.length === 0 ? 0 : 1;
}
