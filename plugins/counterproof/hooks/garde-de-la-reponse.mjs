#!/usr/bin/env node
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { griefsDuLivrable, lotsDe, racineDuLot, supprimerLaTasklist } from "../skills/livrer/scripts/etat-du-lot.mjs";
import { depotDe } from "./depots.mjs";
import { annonceLivre, annonceUnVerdict, ETIQUETTE_DE_LA_GARDE, fichiersDuTour, livrerEnCours, tasklistsDeLaSession, transcriptionDe, travauxEnFond } from "./fichiers-du-tour.mjs";
import { lanceDirectement } from "./lancement.mjs";
import { HUMAIN_PAR_DEFAUT, reglagesDe } from "./reglages.mjs";

const CITATIONS = [/^ {0,3}(`{3,}|~{3,})[^\n]*\n[\s\S]*?^ {0,3}\1[`~]*[ \t]*$/gm, /```[\s\S]*?```/g,/`[^`\n]*`/g, /"[^"\n]*"/g, /^>.*$/gm];
const GUILLEMETS = [
  ["«", "»"],
  ["“", "”"],
];

const sansEntre = (texte, [ouvrant, fermant]) =>
  texte
    .split("\n")
    .map((ligne) => {
      const morceaux = ligne.split(ouvrant);
      return morceaux.slice(1).reduce((garde, morceau) => {
        const fin = morceau.indexOf(fermant);
        return fin === -1 ? `${garde}${ouvrant}${morceau}` : `${garde} ${morceau.slice(fin + 1)}`;
      }, morceaux[0]);
    })
    .join("\n");

export const proseDe = (message) =>
  GUILLEMETS.reduce(sansEntre, CITATIONS.reduce((texte, motif) => texte.replace(motif, " "), message));

const mots = (source) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${source})(?![\\p{L}\\p{N}])`, "iu");
const debutDeMot = (source) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${source})`, "iu");

const QUESTION = "a question in prose";
const OFFRE = "an offer or a wait";
const SEAU = "a leftovers bucket";
const RANGE = "a red filed away from oneself";
const NON_MESURE = "an unmeasured claim";

const entourage = (prose, debut, longueur) =>
  prose.slice(Math.max(0, debut - 60), debut + longueur).replace(/\s+/g, " ").trim();

const parMotif = (motif, raison) => ({
  raison,
  trouve: (prose) => {
    const trouve = motif.exec(prose);
    return trouve === null ? null : entourage(prose, trouve.index, trouve[0].length);
  },
});

const AUTRUI = mots(
  "autres? sessions?|sessions? voisines?|(?:la|une|d['’]une|de la) voisine|another session|other sessions?|neighbou?r(?:ing)? sessions?|(?:the|a) neighbou?r",
);
const ROUGE = debutDeMot("rouge|rougi|échou|échec|cass|erreur|fail|KO(?![\\p{L}])|clone|red(?![\\p{L}])|break|broke|error");
const REPARE = debutDeMot("corrig|répar|réglé|verdi|fix|repair|green");

const NEGATION = /(?:\bpas\b|\brien\b|\bjamais\b|\bsans\b|\bnon\b|\bnot\b|\bno\b|\bnever\b|\bwithout\b|n['’]t\b)[^.!?;\n]{0,20}$/iu;
const REPARE_PARTOUT = new RegExp(REPARE.source, `${REPARE.flags}g`);

const repareSansNegation = (bloc) =>
  [...bloc.matchAll(REPARE_PARTOUT)].some(({ index }) => !NEGATION.test(bloc.slice(Math.max(0, index - 30), index)));

const BLOCS = /\n\s*\n|\n(?=[ \t]*(?:[-*+]|\d+[.)])[ \t])/;

const rougeChezAutrui = {
  raison: RANGE,
  trouve: (prose) => {
    for (const bloc of prose.split(BLOCS)) {
      const phrase = bloc.split(/[.!?;\n]+/).find((p) => AUTRUI.test(p) && ROUGE.test(p));
      if (phrase !== undefined && !repareSansNegation(bloc)) return phrase.replace(/\s+/g, " ").trim();
    }
    return null;
  },
};

const FORMES = [
  parMotif(/\?(\s|$)/u, QUESTION),
  parMotif(
    mots(
      [
        "veux-tu|voulez-vous|souhaites-tu|souhaitez-vous|préfères-tu|préférez-vous|dis-moi|dites-moi",
        "si tu (?:le )?(?:veux|souhaites|préfères)|si vous (?:le )?(?:voulez|souhaitez|préférez)",
        "(?<!ce que )je peux|ce que je peux(?! (?:lire|voir|mesurer|constater|affirmer|dire|établir))|je pourr(?:ai|ais|ions)|feu vert|compte pour (?:toi|vous)|une fois que (?:tu|vous) (?:l['’]|les? |la )?(?:aur|ser)(?:as|ez)",
        "j['’]attends|ton accord|votre accord|ta validation|votre validation|c['’]est (?:ta|votre) décision",
        "à (?:toi|vous) de (?:voir|choisir|trancher|lancer|jouer)|de (?:ton|votre) côté|(?:te|vous) revient|(?:te|vous) reviennent",
        "would you like|do you want|want me to|shall I|should I|let me know|tell me|if you (?:want|like|prefer)|I could",
        "(?<!what )I can(?! (?:see|read|measure|confirm|show|state|say))|green light|go-ahead|your (?:approval|call|decision|validation)",
        "up to you|on your (?:side|end)|I(?:['’]m| am) waiting|waiting for (?:you|your)|once you(?:['’]ve| have)",
      ].join("|"),
    ),
    OFFRE,
  ),
  parMotif(
    mots(
      [
        "à arbitrer|à trancher|hors lot|hors (?:du )?périmètre|hors scope|points? ouverts?|à valider|choix de ma part",
        "écarts? à connaître|limites? connues?|restent? rouges?|flaky|intermittente?s?",
        "dans un second temps|ultérieurement|plus tard|(?:dans |lors d['’]|pour |à )une prochaine (?:session|PR|passe)|(?:à|dans|lors de) la prochaine (?:session|PR|passe)",
        "out of scope|to be decided|open (?:points?|questions?)|known (?:limitations?|limits?|issues?)|still red|flaky|intermittent(?:ly)?",
        "later|next time|follow-up (?:PR|session|pass)|(?:in|for|during) (?:a|the) (?:next|future) (?:session|PR|pass)",
      ].join("|"),
    ),
    SEAU,
  ),
  parMotif(/^[ \t#*_-]*à savoir[ \t*_]*(?::|$)/imu, SEAU),
  parMotif(
    mots(
      [
        "pré-?existante?s?|hors de (?:mes|mon|ce|nos) lots?|hors (?:de )?mon diff|pas dans (?:mon|le) diff",
        "ne (?:vien|provien)(?:nen)?t pas de (?:mes|mon|nos|ce)|n['’](?:est|sont) pas (?:à moi|de moi|le mien|les miens|de mon fait)",
        "pas (?:de|dans) mon lot|(?:est|sont|étai(?:en)?t) à (?:une |d['’])autres? sessions?|existai(?:en)?t (?:déjà )?avant (?:ce|mon|le) lot",
        "pre-?existing|not (?:in|from) my (?:diff|batch|changes?)|outside (?:my|this) (?:batch|diff)|not mine",
        "(?:belongs?|belonged) to (?:another|other) sessions?|existed (?:already )?before (?:this|my|the) batch",
      ].join("|"),
    ),
    RANGE,
  ),
  rougeChezAutrui,
  parMotif(
    mots(
      "probablement|improbable|sans doute|a priori|normalement|en contrepartie|devrait (?:passer|marcher|fonctionner|suffire)|probably|likely|unlikely|presumably|in theory|should (?:pass|work|be enough|suffice)",
    ),
    NON_MESURE,
  ),
];

export const refusDeLaReponse = (message, humain = HUMAIN_PAR_DEFAUT) => {
  const prose = proseDe(message);
  const trouvees = FORMES.map(({ raison, trouve }) => ({ raison, extrait: trouve(prose) })).filter(({ extrait }) => extrait !== null);
  if (trouvees.length === 0) return null;
  const raisons = trouvees.map(({ raison, extrait }) => `${raison} ("${extrait}")`).join("; ");
  return (
    `end of turn refused: ${raisons}. A question to ${humain} is ASKED through AskUserQuestion and only about a product decision, ` +
    "never about what to do or what comes next. What remains is done in this turn: every red of the session or from before it gets fixed, a neighbour's included. " +
    "A file a neighbour touched is not waited on: re-read it just before editing, so none of their changes are lost. " +
    "A long passage runs in the background with its duration announced and is reported when it ends. A claim is measured or withdrawn. Rewrite the whole answer without these forms: it replaces the previous one, and nothing it established is lost. Or ask the question through the tool."
  );
};

export const refusDuLivre = (message, racine, transcription) => {
  if (!annonceLivre(message)) return null;
  const chemins = tasklistsDeLaSession(transcription, racine);
  if (chemins.length === 0)
    return "Delivered without a task list: no task list was written or judged by `etat-du-lot.mjs` in this session. The work goes on until LIVRABLE.";
  const griefs = chemins.flatMap((chemin) =>
    lotsDe(chemin).flatMap((lot) => griefsDuLivrable(lot, racineDuLot(lot, chemin, racine), chemin).map((grief) => `${lot.lot} · ${grief}`)),
  );
  return griefs.length === 0 ? null : `Delivered refused, the task list does not carry it: ${griefs.join("; ")}. The work goes on until LIVRABLE.`;
};

const CODE = /\.(?:[cm]?[jt]sx?|py|sh|sql|prisma|html|css|scss|vue|svelte|go|rs|java|kt|rb|php)$/;
const ecritDuCode = (ecrits) => ecrits.some((chemin) => CODE.test(chemin));

const rapportManquant = (ecrits, message) =>
  !ecritDuCode(ecrits) || annonceUnVerdict(message)
    ? null
    : "Under livrer, a turn that wrote code closes on the skill's report, titled `## Delivered — <screen>` when `etat-du-lot.mjs` judges its task list LIVRABLE, or `## Blocked — <screen>` with its question. Keep looping until then; a turn that only waits for a background breaker or command ends by naming what runs, and its notification brings you back.";

export const rappelDeCloture = (ecrits, dupAst) => {
  if (!ecritDuCode(ecrits)) return null;
  const script = (nom) => `\`node ${fileURLToPath(new URL(`../skills/livrer/scripts/${nom}.mjs`, import.meta.url))} <base>\``;
  const duplication = dupAst ? `with \`pnpm dup:ast\` then ${script("formes")}` : `with ${script("formes")}`;
  return (
    `Before closing, audit and revalidate the code produced: finished features, KISS/DRY simplicity, clear responsibilities, a single business logic between front end and back end, and exchanges through precisely typed routes. Look for semantic duplications beyond the text ${duplication}; centralise computations and their guards, find what the batch leaves without a reader with ${script("sans-lecteur")} and delete it, refactor where useful, and check visible behaviours and the edge cases of the new functions. Fix the gaps, rerun the relevant checks and report the remaining limits; delete only fully finished task lists once validation is secured. This reminder requires neither a commit nor a push.`
  );
};

const exposeDupAst = (racine) => {
  try {
    return typeof JSON.parse(readFileSync(join(racine, "package.json"), "utf8")).scripts?.["dup:ast"] === "string";
  } catch {
    return false;
  }
};

const codeEcritDuTour = (transcription, racine) => fichiersDuTour(transcription).filter((chemin) => chemin.startsWith(`${racine}/`));

const marque = (session) => join(tmpdir(), `garde-de-la-reponse-${String(session ?? "sans-session").replace(/[^\w-]/g, "_")}`);

function juger() {
  try {
    const entree = JSON.parse(readFileSync(0, "utf8"));
    const fichier = marque(entree.session_id);
    const relance = entree.stop_hook_active === true;
    const dejaRefusee = relance && existsSync(fichier);
    rmSync(fichier, { force: true });
    const message = String(entree.last_assistant_message ?? "");
    const racine = process.env.CLAUDE_PROJECT_DIR ?? entree.cwd ?? process.cwd();
    const depot = depotDe(entree.cwd ?? racine).racine;
    const transcription = transcriptionDe(entree);
    const refusDeLaProse = () => {
      const ecrits = codeEcritDuTour(transcription, racine);
      const cloture =
        relance || annonceLivre(message)
          ? null
          : livrerEnCours(transcription)
            ? travauxEnFond(entree)
              ? null
              : rapportManquant(ecrits, message)
            : rappelDeCloture(ecrits, exposeDupAst(depot));
      return [refusDeLaReponse(message, reglagesDe().humain), cloture];
    };
    const refus = [...(dejaRefusee ? [] : refusDeLaProse()), refusDuLivre(message, depot, transcription)].filter((raison) => raison !== null);
    if (refus.length === 0) {
      if (annonceLivre(message)) tasklistsDeLaSession(transcription, depot).forEach(supprimerLaTasklist);
      return;
    }
    writeFileSync(fichier, "");
    process.stderr.write(`${ETIQUETTE_DE_LA_GARDE} ${refus.join("\n\n")}\n`);
    process.exitCode = 2;
  } catch (panne) {
    process.stderr.write(`${ETIQUETTE_DE_LA_GARDE} failure, answer let through: ${panne}\n`);
  }
}

if (lanceDirectement(import.meta.url)) {
  juger();
}
