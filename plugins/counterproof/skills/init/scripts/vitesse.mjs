#!/usr/bin/env node
import { performance } from "node:perf_hooks";

import { depotDe, profilVersionne } from "../../../hooks/depots.mjs";
import { lanceDirectement } from "../../../hooks/lancement.mjs";
import { jouer } from "../../livrer/scripts/etat-du-lot.mjs";
import { manifestes } from "./profil.mjs";

const USAGE = 'lockf -k /tmp/counterproof.suites.lock node vitesse.mjs "<command>" ["<command>"…], or node vitesse.mjs --accelerations';

export const mesurer = (commandes, { racine, durees, jouer, maintenant, dire }) => {
  const connues = Array.isArray(durees) ? durees : [];
  const reussies = [];
  for (const commande of commandes) {
    const depart = maintenant();
    const { exit, coupure } = jouer(racine, commande, "vitesse");
    const secondes = Math.round((maintenant() - depart) / 100) / 10;
    const avant = exit === 0 ? connues.find((duree) => duree?.commande === commande)?.secondes : undefined;
    dire({ commande, secondes, exit, ...(exit === null ? { coupure } : {}), ...(avant === undefined ? {} : { avant }) });
    if (exit === 0) reussies.push({ commande, secondes });
  }
  dire({ durees: reussies });
  return reussies.length === commandes.length ? 0 : 1;
};

const COMPILATEURS_EMBARQUES = ["@angular/core", "vue-tsc", "svelte-check", "@astrojs/check"];
const TEST_NON_VU = "a test that reaches the file only at run time (a file read, a dynamic import) is not seen: the full suite stays before the push";

const majeure = (version) => Number(/^[\^~]?(\d+)(?:\.[\dx]+){0,2}$/.exec(version)?.[1] ?? NaN);

const ACCELERATIONS = [
  {
    geste: "TypeScript 7 for the typecheck only, TypeScript 6 kept beside it under an npm alias",
    risque: "the options deprecated in 6.0 become errors; typescript-eslint and ts-jest still need TypeScript 6",
    source: "https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/",
    convient: ({ versions, porte }) => versions("typescript").length > 0 && versions("typescript").every((version) => [5, 6].includes(majeure(version))) && !COMPILATEURS_EMBARQUES.some(porte),
  },
  {
    geste: "vitest related --run <fichiers>",
    risque: TEST_NON_VU,
    source: "https://vitest.dev/guide/cli",
    convient: ({ porte, cible }) => porte("vitest") && !cible.includes("vitest related"),
  },
  {
    geste: "jest --findRelatedTests <fichiers>",
    risque: TEST_NON_VU,
    source: "https://jestjs.io/docs/cli",
    convient: ({ porte, cible }) => porte("jest") && !cible.includes("--findRelatedTests"),
  },
  {
    geste: "the SWC builder of the Nest CLI (`@swc/cli` and `@swc/core`, `\"builder\": \"swc\"` in nest-cli.json)",
    risque: "SWC checks no type: the typecheck stays a command of its own",
    source: "https://docs.nestjs.com/recipes/swc",
    convient: ({ versions, porte }) => porte("@nestjs/core") && porte("@nestjs/cli") && !porte("@swc/core") && versions("@nestjs/cli").every((version) => majeure(version) >= 10),
  },
];

export const accelerationsPour = (racine) => {
  const declarees = manifestes(racine).flatMap((paquet) => [...Object.entries(paquet.dependencies ?? {}), ...Object.entries(paquet.devDependencies ?? {})]);
  const versions = (nom) => declarees.filter(([declare]) => declare === nom).map(([, version]) => String(version));
  const depot = { versions, porte: (nom) => versions(nom).length > 0, cible: String(profilVersionne(racine).cible ?? "") };
  return ACCELERATIONS.filter(({ convient }) => convient(depot)).map(({ geste, risque, source }) => ({ geste, risque, source }));
};

if (lanceDirectement(import.meta.url)) {
  const commandes = process.argv.slice(2);
  const { racine } = depotDe(process.cwd(), {});
  const dire = (ligne) => process.stdout.write(`${JSON.stringify(ligne)}\n`);
  if (commandes.length === 1 && commandes[0] === "--accelerations") accelerationsPour(racine).forEach(dire);
  else if (commandes.length === 0 || commandes.some((commande) => commande.startsWith("--") || /\blockf\b/.test(commande))) {
    process.stderr.write(commandes.some((commande) => /\blockf\b/.test(commande)) ? "give the command without lockf: vitesse.mjs already runs under the lock\n" : `${USAGE}\n`);
    process.exitCode = 2;
  } else process.exitCode = mesurer(commandes, { racine, durees: profilVersionne(racine).durees, jouer, maintenant: () => performance.now(), dire });
}
