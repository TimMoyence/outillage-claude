import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { refusDeLaReponse, refusDuLivre } from "./garde-de-la-reponse.mjs";

const ETAT = fileURLToPath(new URL("../skills/livrer/scripts/etat-du-lot.mjs", import.meta.url));
const { NODE_TEST_CONTEXT: _contexteDuLanceur, ...HORS_DU_LANCEUR } = process.env;
const jouerLeJuge = (racine, tasklist, options) => spawnSync(process.execPath, [ETAT, tasklist, ...options], { cwd: racine, encoding: "utf8", env: HORS_DU_LANCEUR });
const juge = (racine, tasklist, ...options) => {
  const passage = jouerLeJuge(racine, tasklist, options);
  assert.equal(passage.status, 0, passage.stdout + passage.stderr);
};
const coder = (racine, valeur) => writeFileSync(join(racine, "a.mjs"), `export const a = ${valeur};\n`);
const rougir = (racine, tasklist) => {
  coder(racine, 0);
  jouerLeJuge(racine, tasklist, ["--vert"]);
};
const reverdir = (racine, tasklist) => {
  coder(racine, 1);
  juge(racine, tasklist, "--vert");
};

const depotLivre = () => {
  const racine = mkdtempSync(join(tmpdir(), "livre-"));
  spawnSync("git", ["init", "-q", racine]);
  coder(racine, 0);
  writeFileSync(
    join(racine, "a.test.mjs"),
    'import assert from "node:assert/strict";\nimport { test } from "node:test";\nimport { a } from "./a.mjs";\ntest("a", () => assert.equal(a, 1));\n',
  );
  const liste = {
    objectif: "a vaut 1.",
    fini_quand: "S1 est vert.",
    cadrage: { valide: "Tim : « ok »", critique: { status: "CLEAR" } },
    cmd: "node --test {test}",
    lots: [
      {
        lot: "a",
        mode: "bug",
        objectif: "a vaut 1.",
        fichiers: ["a.mjs"],
        cas: [{ id: "S1", regle: "a vaut 1.", exemples: ["a → 1"], contre_exemples: ["a → jamais 0"], test: "a.test.mjs :: a", etat: "todo" }],
        audit: { shortstat: "1 file", duplications: "0", jumelles: "aucune", familles: "aucune autre occurrence", orphelins: "SANS_LECTEUR=0" },
      },
    ],
  };
  const tasklist = join(racine, "..", `${racine.split("/").pop()}-a.tasklist.json`);
  writeFileSync(tasklist, JSON.stringify(liste));
  juge(racine, tasklist, "--gel");
  reverdir(racine, tasklist);
  juge(racine, tasklist, "--breaker", "CLEAR");
  commiter(racine, tasklist);
  const transcription = join(racine, "session.jsonl");
  transcrire(transcription, [], tasklist);
  return { racine, tasklist, liste: JSON.parse(readFileSync(tasklist, "utf8")), transcription };
};
const commiter = (racine, tasklist) => {
  juge(racine, tasklist, "--commit");
  for (const args of [["add", "a.mjs", "a.test.mjs"], ["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "-F", `${tasklist}.juge/message.txt`]]) spawnSync("git", ["-C", racine, ...args]);
};
const RAPPORT_LIVRE = "## Livré — Pointage Tech : la frise garde la durée d'un bloc déplacé\n\n- **Glisser** — le bloc garde sa durée. `src/frise.js:12` · `frise.test.js` rouge avant, vert après";

const transcrire = (transcription, ecrits, tasklist) =>
  writeFileSync(
    transcription,
    [
      ...(tasklist ? [{ type: "assistant", message: { content: [{ type: "tool_use", name: "Bash", input: { command: `node skills/livrer/scripts/etat-du-lot.mjs ${tasklist} --gel S1` } }] } }] : []),
      { type: "user", message: { content: "corrige" } },
      ...ecrits.map((chemin) => ({ type: "assistant", message: { content: [{ type: "tool_use", name: "Edit", input: { file_path: chemin } }] } })),
    ]
      .map((ligne) => JSON.stringify(ligne))
      .join("\n"),
  );

const passe = (messages) => {
  for (const message of messages) assert.equal(refusDeLaReponse(message), null, `${message} a ete refuse a tort`);
};
const refuse = (messages, motif) => {
  for (const message of messages) assert.match(refusDeLaReponse(message) ?? "", motif, `${message} a franchi le garde`);
};

test("un rapport qui cite une question, une URL ou du code passe", () => {
  passe([
    "Le lot est vert : 23 tests passent, eslint rend 0.",
    "Le lot est poussé : pre-push vert, 23 tests ajoutés, eslint rend 0.",
    "Tim a demandé « pourquoi le total diverge ? » : la marge omettait l'intérim.",
    "La route `GET /dossiers?exercice=2025` rend 200.",
    "```ts\nconst x = a ? b : c;\n```\nCorrigé dans `apps/api/src/a.ts:12`.",
    "> Est-ce juste ?\n\nOui : le classeur donne 12 400 €.",
    "Le seuil est improbablement bas pour un mot comme lotissement.",
    "Deux causes, à savoir le cache et la base.",
    "`pnpm test:integration` est lancé en fond (≈ 50 min, caffeinate) ; je rapporte à sa fin.",
  ]);
});

test("un bloc a quatre accents graves cite tout ce qu'il contient, bloc imbrique compris", () => {
  passe([
    "Le prompt :\n\n````markdown\nRegles :\n\n```markdown\n3. Tout rouge d'une voisine se corrige.\nOn commite ?\n```\n\nPuis le profil :\n\n```json\n{}\n```\n````\n\nIl est identique au fichier.",
    "~~~~\n```\nJe peux aussi ouvrir la PR.\n```\n~~~~\nLe fichier est écrit.",
  ]);
});

test("une question, une offre ou une attente en prose est refusee", () => {
  refuse(["On commite ?", "Je pousse maintenant ?\n\nLe reste est vert."], /question in prose/);
  refuse(
    [
      "Veux-tu que je lance le pre-push.",
      "Je peux aussi ouvrir la PR.",
      "Dis-moi si ça te va.",
      "Dites-moi si ça vous va.",
      "J'attends la fin du passage 4.",
      "J'attends ton feu vert.",
      "Le merge vous revient.",
      "La relance Linux est de votre côté.",
      "Si l'un de ces cas compte pour toi, je peux le corriger, en commençant par un test.",
      "Je pourrais ensuite brancher l'écran.",
      "Ce que je pourrais faire ensuite : brancher l'écran.",
      "Ce que je peux ajouter, c'est un test.",
      "Pour le commit, la PR et la mise en production, c'est ta décision.",
      "Une fois que tu l'auras rendu accessible au sandbox, la skill publier pourra se charger du commit.",
    ],
    /offer or a wait/,
  );
  passe([
    "Je ne peux pas lire la trace : elle est supprimée à la fin du run, donc je l'ai rejoué.",
    "Breaker : COUNTEREXAMPLE au plafond, arbitré le 21/11 selon ta décision : la découpe tient.",
    "Une fois que tu as saisi les deux plages, le serveur soustrait la pause.",
    "Tout ce que je peux lire du journal confirme EXIT=0.",
    "Ce que je peux affirmer : EXIT=0.",
  ]);
});

test("un accord ou une validation déjà donnés, l'état local du push et une étiquette « De ton côté » passent ; les vraies offres restent refusées", () => {
  passe([
    "La mise en production est faite avec ton accord du 12/12.",
    "Deux bulles réécrites, sur ta validation : la phrase tient en une ligne.",
    "Je n'ai pas redemandé ton accord pour ce push, que ton message nommait.",
    "Le push attend ton accord : 3 commits d'avance sur origin/main, a1b2c3d.",
    "- **De ton côté** : les gabarits de PROMPTER.md fixent le critère de fin.",
  ]);
  refuse(["Je pousse dès que j'ai ton accord.", "La relance Linux est de votre côté.", "J'attends ton feu vert.", "J'attends la fin du passage 4."], /offer or a wait/);
});

test("une question à l'humain se pose par AskUserQuestion, quatre au plus par appel, jamais en prose", () => {
  const refus = refusDeLaReponse("On commite ?");
  assert.match(refus, /AskUserQuestion, up to four questions per call/);
  assert.doesNotMatch(refus, /only about a product decision/);
});

test("un seau de reste est refuse", () => {
  refuse(
    [
      "Points ouverts : la vue mensuelle.",
      "C'est hors lot.",
      "C'est hors périmètre.",
      "Restent rouges : deux specs, préexistantes.",
      "Limites connues : le plan des pistes.",
      "Points à trancher : la largeur du sélecteur.",
      "Écarts à connaître : aucun.",
      "Le test est flaky sous charge.",
      "On le traitera dans un second temps.",
      "Le lot est vert.\n\nÀ savoir : le bundle pèse 1,2 Mo.",
      "Le lot est vert.\n\n**À savoir**\n- le bundle pèse 1,2 Mo.",
    ],
    /leftovers bucket/,
  );
});

test("un report a plus tard est refuse, pas la phrase qui dit ce que la suite n'aura pas a refaire", () => {
  refuse(["On le reprendra dans une prochaine session.", "Je le ferai lors d'une prochaine PR.", "À voir à la prochaine passe."], /leftovers bucket/);
  passe(["Tes choix sont enregistrés, pour qu'une prochaine session ne te les redemande pas."]);
});

test("le refus nomme celui que les reglages designent", () => {
  assert.match(refusDeLaReponse("On commite ?", "Élodie") ?? "", /question to Élodie/);
});

test("le refus demande la reponse entiere, pour que la reponse finale ne perde rien de ce qui etait etabli", () => {
  const refus = refusDeLaReponse("Le lot est vert.\n\nOn commite ?") ?? "";
  assert.match(refus, /Rewrite the whole answer without these forms/);
  assert.doesNotMatch(refus, /Rewrite the end/);
});

test("un rouge range chez une autre session ou avant le lot est refuse", () => {
  refuse(
    [
      "**Ce qui reste, hors de mes lots** - `dup:prod` relève un clone dans `apps/web`.",
      "**Ce qui reste rouge, et ne vient pas de mes changements** - Six fichiers de test web échouent.",
      "Les rouges qui restent ne viennent pas de mes changements.",
      "Le lint casse à cause d'une règle neuve d'une autre session : ce n'est pas dans mon diff.",
      "**Ce qui reste rouge et n'est pas à moi.** La voisine retire les libellés.",
      "Seuls les deux tests étaient à moi ; les six autres sont à d'autres sessions.",
      "La plupart existaient avant ce lot et relèvent de M2.web.",
      "Deux specs échouent sur le travail de la session voisine.",
      "Le typecheck rougit sur un fichier d'une autre session.",
      "Un rouge préexistant sur `a.spec.ts`.",
      "Ce rouge est pré-existant.",
      "Deux specs échouent sur le travail de la session voisine. Je n'ai rien corrigé.",
      "Le typecheck rougit sur un fichier d'une autre session, pas encore corrigé.",
    ],
    /red filed away/,
  );
  passe([
    "Un fichier tenu par une session voisine se relit juste avant l'édition.",
    "Le commit embarque les hunks de la session voisine dans `a.ts`, nommés dans le message.",
    "Je n'ai touché que mes lignes dans les six fichiers tenus par la voisine.",
    "Le rouge de la session voisine est corrigé : `a.spec.ts` passe, 12 sur 12.",
    "Le rouge venait de mon propre lot : corrigé dans `a.ts:3`.",
    "**1. Un test rouge dans un fichier modifié hier par une autre session.**\nJe le corrige dans mon lot.",
    "1. **Test rouge dans un fichier d'une autre session** : je le corrige dans mon lot, après relecture.",
  ]);
});

test("le rouge d'un fichier tenu par une voisine active se corrige aussi, relu juste avant l'edition", () => {
  const laisse = "Deux specs échouent dans `apps/web/a.spec.ts:12`, tenu par une session voisine active : je n'y touche pas.";
  const refus = refusDeLaReponse(laisse) ?? "";
  assert.match(refus, /red filed away/);
  assert.match(refus, /re-read it just before editing/);
  assert.doesNotMatch(refus, /active neighbour still holds/);
  assert.match(refusDeLaReponse("`apps/web/a.spec.ts:12` échoue chez la voisine ; je peux aussi le corriger.") ?? "", /offer or a wait/);
});

test("une affirmation non mesuree est refusee", () => {
  refuse(
    [
      "La cause est probablement le cache.",
      "La branche est sans doute la même chose en plus abouti.",
      "Ça devrait passer au push.",
    ],
    /unmeasured claim/,
  );
});

test("les memes formes se refusent en anglais, et un rapport anglais mesure passe", () => {
  refuse(["Shall I commit?", "Want me to open the PR?"], /question in prose/);
  refuse(
    [
      "I can also open the PR.",
      "Let me know if that works for you.",
      "I could wire the screen next.",
      "I'm waiting for your go-ahead.",
      "The merge is up to you.",
      "If you want, I can fix it test first.",
      "Once you have given access, the skill will commit.",
    ],
    /offer or a wait/,
  );
  refuse(
    ["That is out of scope.", "Open points: the monthly view.", "Known limitations: the track plan.", "Two specs are still red.", "The test is flaky under load.", "We will handle it in a follow-up PR.", "I'll do it later."],
    /leftovers bucket/,
  );
  refuse(
    [
      "Two specs fail, but they are pre-existing.",
      "The lint breaks on a rule from another session: it is not in my diff.",
      "The typecheck fails on a file of a neighbouring session.",
    ],
    /red filed away/,
  );
  refuse(["The cause is probably the cache.", "It should pass on push."], /unmeasured claim/);
  passe([
    "The batch is green: 23 tests pass, eslint returns 0.",
    "I cannot read the trace: it is deleted at the end of the run, so I replayed it.",
    "The red of the neighbouring session is fixed: `a.spec.ts` passes, 12 of 12.",
    "A file held by a neighbouring session is re-read just before editing.",
  ]);
});

const depotEcrit = (racine, base, tour) => {
  const ecrire = (fichiers) =>
    Object.entries(fichiers).forEach(([chemin, contenu]) => {
      mkdirSync(dirname(join(racine, chemin)), { recursive: true });
      writeFileSync(join(racine, chemin), contenu);
    });
  spawnSync("git", ["init", "-q", racine]);
  ecrire(base);
  spawnSync("git", ["-C", racine, "add", "-A"]);
  spawnSync("git", ["-C", racine, "-c", "user.name=t", "-c", "user.email=t@exemple.invalid", "commit", "-q", "-m", "base"]);
  ecrire(tour);
  return Object.keys(tour).map((chemin) => join(racine, chemin));
};

const depotDuTour = (base, tour) => {
  const racine = realpathSync(mkdtempSync(join(tmpdir(), "audit-")));
  const transcription = join(tmpdir(), `audit-${randomUUID()}.jsonl`);
  transcrire(transcription, depotEcrit(racine, base, tour));
  return (message, entree = {}) =>
    finDeTour({ session_id: `test-${randomUUID()}`, cwd: racine, transcript_path: transcription, last_assistant_message: message, ...entree }, { CLAUDE_PROJECT_DIR: racine });
};
const TAUX = { "src/taux.ts": "export const tauxDeMarge = (marge: number, ca: number) => marge / ca;\n" };

test("un tour qui a écrit du code lance l'audit par ses commandes, et ne refuse que sur ce qu'elles trouvent", () => {
  const orphelin = depotDuTour({ "src/main.ts": "console.log(1);\n" }, TAUX)("Taux ajouté : 3 tests passent.");
  assert.equal(orphelin.status, 2, orphelin.stderr);
  assert.match(orphelin.stderr, /sans-lecteur\.mjs HEAD src\/taux\.ts/);
  assert.match(orphelin.stderr, /tauxDeMarge {2}src\/taux\.ts:1 {2}no reader/);
  const lu = depotDuTour({ "src/main.ts": "console.log(1);\n" }, { ...TAUX, "src/main.ts": 'import { tauxDeMarge } from "./taux";\nconsole.log(tauxDeMarge(1, 2));\n' })("Taux ajouté : 3 tests passent.");
  assert.deepEqual({ code: lu.status, stderr: lu.stderr }, { code: 0, stderr: "" });
});

test("un dépôt qui expose dup:ast le joue sur le diff, et refuse sur la recopie qu'il trouve", () => {
  const fin = depotDuTour(
    { "package.json": JSON.stringify({ scripts: { "dup:ast": "node dup.mjs" } }), "dup.mjs": 'process.stdout.write(process.argv.includes("--diff") ? "recopie : src/a.ts ~ src/b.ts\\n" : "");\nprocess.exitCode = 1;\n' },
    { "src/a.ts": "console.log(2);\n" },
  );
  const refus = fin("Le lot est vert : 4 tests passent.");
  assert.equal(refus.status, 2, refus.stderr);
  assert.match(refus.stderr, /pnpm -s dup:ast --diff/);
  assert.match(refus.stderr, /recopie : src\/a\.ts ~ src\/b\.ts/);
});

test("un tour qui écrit dans deux dépôts d'un même dossier audite chacun chez lui, quel que soit le dépôt d'où la session parle", () => {
  const dossier = realpathSync(mkdtempSync(join(tmpdir(), "audit-")));
  const [app, api] = ["app", "api"].map((nom) => join(dossier, nom));
  const ecrits = [
    ...depotEcrit(app, { "src/main.ts": "console.log(1);\n" }, TAUX),
    ...depotEcrit(api, { "src/main.ts": "console.log(1);\n" }, { "src/marge.ts": "export const margeBrute = (ca: number) => ca;\n" }),
  ];
  const transcription = join(tmpdir(), `audit-${randomUUID()}.jsonl`);
  transcrire(transcription, ecrits);
  const fin = finDeTour({ session_id: `test-${randomUUID()}`, cwd: app, transcript_path: transcription, last_assistant_message: "Taux ajouté : 3 tests passent." }, { CLAUDE_PROJECT_DIR: dossier });
  assert.equal(fin.status, 2, fin.stderr);
  assert.doesNotMatch(fin.stderr, /outside repository/);
  assert.match(fin.stderr, /tauxDeMarge {2}src\/taux\.ts:1 {2}no reader/);
  assert.match(fin.stderr, /margeBrute {2}src\/marge\.ts:1 {2}no reader/);
});

test("ni une lecture ni une écriture hors code ne lancent l'audit", () => {
  const fin = depotDuTour({ "src/main.ts": "console.log(1);\n" }, { "README.md": "# Notes\n" });
  assert.equal(fin("Notes écrites.").status, 0);
});

const script = fileURLToPath(new URL("./garde-de-la-reponse.mjs", import.meta.url));
const finDeTour = (entree, env = {}) =>
  spawnSync(process.execPath, [script], { input: JSON.stringify(entree), encoding: "utf8", env: { ...process.env, ...env } });

test("une relance deja refusee passe, la suivante est jugee de nouveau", () => {
  const session = `test-${randomUUID()}`;
  const fin = (stopHookActive) => finDeTour({ session_id: session, stop_hook_active: stopHookActive, last_assistant_message: "On commite ?" });
  assert.equal(fin(false).status, 2);
  assert.equal(fin(true).status, 0);
  assert.equal(fin(true).status, 2);
  assert.equal(fin(true).status, 0);
});

test("le rouge d'un fichier ecrit par une voisine active se refuse, comme celui d'une voisine eteinte ou de la session", () => {
  const depot = mkdtempSync(join(tmpdir(), "garde-de-la-reponse-"));
  const projets = join(depot, "projets");
  mkdirSync(join(projets, "moi"), { recursive: true });
  mkdirSync(join(projets, "voisine"));
  const moi = join(projets, "moi", "session.jsonl");
  const voisine = join(projets, "voisine", "session.jsonl");
  const fichier = join(depot, "src/a.ts");
  const fin = () =>
    finDeTour(
      { session_id: `test-${randomUUID()}`, cwd: depot, transcript_path: moi, last_assistant_message: "`src/a.ts:3` échoue chez la session voisine, qui y travaille : je n'y touche pas." },
      { CLAUDE_PROJECT_DIR: depot },
    );
  transcrire(moi, []);
  transcrire(voisine, [fichier]);
  assert.match(fin().stderr, /red filed away/);
  const ilYaDeuxHeures = new Date(Date.now() - 2 * 60 * 60 * 1000);
  utimesSync(voisine, ilYaDeuxHeures, ilYaDeuxHeures);
  assert.match(fin().stderr, /red filed away/);
  transcrire(voisine, [fichier]);
  transcrire(moi, [fichier]);
  assert.match(fin().stderr, /red filed away/);
});

test("un LIVRÉ n'existe que sur une task list livrable", () => {
  const { racine, tasklist, transcription } = depotLivre();
  assert.equal(refusDuLivre("Le lot est vert : 4 tests passent.", racine, transcription), null);
  assert.equal(refusDuLivre(RAPPORT_LIVRE, racine, transcription), null);
  rougir(racine, tasklist);
  assert.match(refusDuLivre(RAPPORT_LIVRE, racine, transcription) ?? "", /S1 rouge/);
});

test("un LIVRÉ juge la task list que la session a tenue, sans que le rapport la cite ni recopie ses preuves", () => {
  const { racine, tasklist, transcription } = depotLivre();
  const sansTasklist = join(racine, "autre.jsonl");
  transcrire(sansTasklist, [], undefined);
  assert.match(refusDuLivre(RAPPORT_LIVRE, racine, sansTasklist) ?? "", /Delivered without a task list/);
  assert.doesNotMatch(RAPPORT_LIVRE, /tasklist|EXIT=1/);
  assert.equal(refusDuLivre(RAPPORT_LIVRE, racine, transcription), null);
  const ecrite = join(racine, "ecrite.jsonl");
  writeFileSync(ecrite, JSON.stringify({ type: "assistant", message: { content: [{ type: "tool_use", name: "Write", input: { file_path: tasklist } }] } }));
  assert.equal(refusDuLivre(RAPPORT_LIVRE, racine, ecrite), null);
  const lue = join(racine, "lue.jsonl");
  writeFileSync(lue, JSON.stringify({ type: "assistant", message: { content: [{ type: "tool_use", name: "Bash", input: { command: `cat ${tasklist}` } }] } }));
  assert.match(refusDuLivre(RAPPORT_LIVRE, racine, lue) ?? "", /Delivered without a task list/);
});

test("le verdict est le titre du rapport, jamais une mention en cours de phrase", () => {
  const { racine, transcription } = depotLivre();
  const sansTasklist = join(racine, "autre.jsonl");
  transcrire(sansTasklist, [], undefined);
  assert.match(refusDuLivre("# Livré — Pointage Tech\n\nLa frise garde la durée.", racine, sansTasklist) ?? "", /Delivered without a task list/);
  assert.match(refusDuLivre("## Delivered — Timesheet\n\nThe timeline keeps the duration.", racine, sansTasklist) ?? "", /Delivered without a task list/);
  assert.equal(refusDuLivre("The batch is not delivered yet.\n\n## Delivered yesterday", racine, sansTasklist), null);
  assert.equal(refusDuLivre("Le lot n'est pas encore livré.\n\n## Livrées hier", racine, sansTasklist), null);
  assert.equal(refusDuLivre("Le gabarit :\n\n```markdown\n## Livré — <écran> : <la feature>\n```", racine, sansTasklist), null);
  assert.equal(refusDuLivre(RAPPORT_LIVRE, racine, transcription), null);
});

test("un LIVRÉ ne croit pas l'état que la task list affiche, seulement ce que le juge a vu", () => {
  const { racine, tasklist, liste, transcription } = depotLivre();
  const recopiee = tasklist.replace(/-a\.tasklist\.json$/, "-b.tasklist.json");
  writeFileSync(recopiee, JSON.stringify({ ...liste, lots: [{ ...liste.lots[0], lot: "b" }] }));
  transcrire(transcription, [], recopiee);
  assert.match(refusDuLivre(RAPPORT_LIVRE, racine, transcription) ?? "", /b · S1 not frozen: --gel/);
});

test("un LIVRÉ attend chaque lot de la task list, et que git ait vu le commit de chacun", () => {
  const { racine, tasklist, liste, transcription } = depotLivre();
  spawnSync("git", ["-C", racine, "rm", "-q", "--cached", "a.mjs"]);
  assert.match(refusDuLivre(RAPPORT_LIVRE, racine, transcription) ?? "", /a · closed, its commit not seen in git: run the commit --commit printed/);
  spawnSync("git", ["-C", racine, "add", "a.mjs"]);
  assert.equal(refusDuLivre(RAPPORT_LIVRE, racine, transcription), null);
  writeFileSync(tasklist, JSON.stringify({ ...liste, lots: [...liste.lots, { ...liste.lots[0], lot: "b", cas: [{ ...liste.lots[0].cas[0], id: "B1" }] }] }));
  assert.match(refusDuLivre(RAPPORT_LIVRE, racine, transcription) ?? "", /b · B1 not frozen: --gel/);
});

test("un LIVRÉ se juge dans le dépôt que nomme sa task list, même quand la session parle depuis son dossier parent", () => {
  const { racine, tasklist, liste, transcription } = depotLivre();
  writeFileSync(tasklist, JSON.stringify({ ...liste, depot: basename(racine) }));
  assert.equal(refusDuLivre(RAPPORT_LIVRE, dirname(racine), transcription), null);
  writeFileSync(join(racine, "a.mjs"), "export const a = 2;\n");
  assert.match(refusDuLivre(RAPPORT_LIVRE, dirname(racine), transcription) ?? "", /the batch moved since the breaker's judgement/);
});

test("le hook refuse un LIVRÉ non livrable, et ne rappelle pas l'audit sur un LIVRÉ livrable", () => {
  const { racine, tasklist, transcription } = depotLivre();
  transcrire(transcription, [join(racine, "a.mjs")], tasklist);
  const fin = () =>
    finDeTour(
      { session_id: `test-${randomUUID()}`, cwd: racine, transcript_path: transcription, last_assistant_message: RAPPORT_LIVRE },
      { CLAUDE_PROJECT_DIR: racine },
    );
  writeFileSync(join(racine, "a.mjs"), "export const a = 1;\nexport const b = 2;\n");
  const refus = fin();
  assert.equal(refus.status, 2);
  assert.match(refus.stderr, /the batch moved since the breaker's judgement/);
  assert.doesNotMatch(refus.stderr, /the audit of the code this turn wrote/);
  juge(racine, tasklist, "--vert");
  juge(racine, tasklist, "--breaker", "CLEAR");
  assert.match(fin().stderr, /a · ready: run --commit, which closes it and prints its commit/);
  commiter(racine, tasklist);
  assert.equal(fin().status, 0);
});

test("un LIVRÉ accepté supprime sa task list et l'état de son juge, un LIVRÉ refusé les garde", () => {
  const { racine, tasklist, transcription } = depotLivre();
  const fin = (message) =>
    finDeTour({ session_id: `test-${randomUUID()}`, cwd: racine, transcript_path: transcription, last_assistant_message: message }, { CLAUDE_PROJECT_DIR: racine });
  assert.equal(fin(`${RAPPORT_LIVRE}\n\nOn commite ?`).status, 2);
  assert.equal(existsSync(tasklist), true);
  assert.equal(existsSync(`${tasklist}.juge`), true);
  assert.equal(fin(RAPPORT_LIVRE).status, 0);
  assert.equal(existsSync(tasklist), false);
  assert.equal(existsSync(`${tasklist}.juge`), false);
});

test("une relance apres refus juge encore le LIVRÉ et supprime sa task list s'il est livrable", () => {
  const { racine, tasklist, transcription } = depotLivre();
  const session = `test-${randomUUID()}`;
  const fin = (message, stopHookActive) =>
    finDeTour({ session_id: session, cwd: racine, transcript_path: transcription, stop_hook_active: stopHookActive, last_assistant_message: message }, { CLAUDE_PROJECT_DIR: racine });
  assert.equal(fin("On commite ?", false).status, 2);
  rougir(racine, tasklist);
  const relance = fin(RAPPORT_LIVRE, true);
  assert.equal(relance.status, 2);
  assert.match(relance.stderr, /S1 rouge/);
  reverdir(racine, tasklist);
  assert.equal(fin(RAPPORT_LIVRE, true).status, 0);
  assert.equal(existsSync(tasklist), false);
});

const sousLivrer = (ecrits, suite = []) => {
  const depot = mkdtempSync(join(tmpdir(), "garde-de-la-reponse-"));
  const transcription = join(depot, "session.jsonl");
  const lignes = [
    { type: "user", message: { content: "<command-message>counterproof:livrer</command-message>\n<command-name>/counterproof:livrer</command-name>" } },
    ...ecrits.map((chemin) => ({ type: "assistant", message: { content: [{ type: "tool_use", name: "Edit", input: { file_path: join(depot, chemin) } }] } })),
    ...suite,
  ];
  writeFileSync(transcription, lignes.map((ligne) => JSON.stringify(ligne)).join("\n"));
  return (message, entree = {}) =>
    finDeTour({ session_id: `test-${randomUUID()}`, cwd: depot, transcript_path: transcription, last_assistant_message: message, ...entree }, { CLAUDE_PROJECT_DIR: depot });
};

const lance = (id, nom, input, resultat) => [
  { type: "assistant", message: { content: [{ type: "tool_use", id, name: nom, input }] } },
  { type: "user", message: { content: [{ type: "tool_result", tool_use_id: id, content: [{ type: "text", text: resultat }] }] } },
];
const LANCE_LE_BREAKER = lance("t1", "Agent", { subagent_type: "counterproof:breaker", description: "Breaker final" }, "Async agent launched successfully.\nagentId: a82ffe0c22a1e4e98 (internal ID)");
const LANCE_LA_SUITE = lance(
  "t2",
  "Bash",
  { command: "pnpm test > \"$LOG\" 2>&1 && git commit -F msg -- src/a.ts", run_in_background: true },
  "Command running in background with ID: bdjntoqnn. Output is being written to: /tmp/x.output",
);
const LANCE_UN_SERVEUR = lance("t4", "Bash", { command: "pnpm dev --port 3001", run_in_background: true }, "Command running in background with ID: srv001. Output is being written to: /tmp/s.output");
const notification = (id, statut) => ({
  type: "queue-operation",
  operation: "enqueue",
  content: `<task-notification>\n<task-id>${id}</task-id>\n<status>${statut}</status>\n<summary>fini</summary>\n</task-notification>`,
});
const ATTENTE = "S2 est verte, le breaker final relit le diff en fond : je reprends à son verdict.";

test("sous livrer, un tour qui attend un travail en fond se clôt sans rapport : sa notification le relance", () => {
  const fin = sousLivrer(["src/a.ts"]);
  assert.equal(fin(ATTENTE, { background_tasks: [{ id: "a82ffe0c22a1e4e98", type: "subagent", status: "running", description: "Breaker final" }] }).status, 0);
  assert.equal(fin(ATTENTE, { background_tasks: [] }).status, 2);
  assert.equal(fin(ATTENTE, { background_tasks: [{ id: "x", type: "subagent", status: "completed", description: "Breaker final" }] }).status, 2);
  assert.equal(fin(ATTENTE, { background_tasks: [{ id: "c", type: "shell", status: "running", command: "pnpm test && git commit -F m -- a.ts" }] }).status, 0);
  const jAttends = "Le breaker final relit le diff en fond. J'attends son verdict.";
  assert.equal(fin(jAttends, { background_tasks: [{ id: "a82ffe0c22a1e4e98", type: "subagent", status: "running", description: "Breaker final" }] }).status, 0);
  assert.match(fin(jAttends, { background_tasks: [] }).stderr, /offer or a wait/);
});

test("un serveur laissé en fond ne finit jamais : il ne dispense pas du rapport", () => {
  const fin = sousLivrer(["src/a.ts"], LANCE_UN_SERVEUR);
  assert.equal(fin(ATTENTE).status, 2);
  assert.equal(fin(ATTENTE, { background_tasks: [{ id: "srv001", type: "shell", status: "running", command: "pnpm dev --port 3001" }] }).status, 2);
});

test("sans background_tasks, la transcription dit ce qui tourne encore : lancé, relancé par SendMessage, jusqu'à sa notification de fin", () => {
  assert.equal(sousLivrer(["src/a.ts"], LANCE_LE_BREAKER)(ATTENTE).status, 0);
  assert.equal(sousLivrer(["src/a.ts"], LANCE_LA_SUITE)(ATTENTE).status, 0);
  assert.equal(sousLivrer(["src/a.ts"], [...LANCE_LE_BREAKER, notification("a82ffe0c22a1e4e98", "completed")])(ATTENTE).status, 2);
  assert.equal(sousLivrer(["src/a.ts"], [...LANCE_LA_SUITE, notification("bdjntoqnn", "failed")])(ATTENTE).status, 2);
  const relance = [
    ...LANCE_LE_BREAKER,
    notification("a82ffe0c22a1e4e98", "completed"),
    { type: "assistant", message: { content: [{ type: "tool_use", id: "t3", name: "SendMessage", input: { to: "a82ffe0c22a1e4e98", message: "passe sur le delta" } }] } },
  ];
  assert.equal(sousLivrer(["src/a.ts"], relance)(ATTENTE).status, 0);
});

test("un travail en fond ne laisse passer ni une attente de l'humain ni un faux LIVRÉ", () => {
  const fin = sousLivrer(["src/a.ts"], LANCE_LE_BREAKER);
  assert.match(fin("Le breaker tourne. J'attends ton feu vert.").stderr, /offer or a wait/);
  assert.match(fin(RAPPORT_LIVRE).stderr, /Delivered without a task list/);
});

test("sous livrer, un tour qui a écrit du code sans rendre de verdict reçoit celui du juge sur sa task list, sans audit de clôture", () => {
  const fin = sousLivrer(["src/a.ts"]);
  const enRoute = fin("S2 est verte : 4 tests passent, EXIT=0.");
  assert.equal(enRoute.status, 2);
  assert.match(enRoute.stderr, /no task list written or judged by `etat-du-lot\.mjs`/);
  assert.doesNotMatch(enRoute.stderr, /sans-lecteur/);
  const { racine, tasklist } = depotLivre();
  const transcription = join(racine, "livrer.jsonl");
  writeFileSync(
    transcription,
    [
      { type: "user", message: { content: "<command-message>counterproof:livrer</command-message>\n<command-name>/counterproof:livrer</command-name>" } },
      { type: "assistant", message: { content: [{ type: "tool_use", name: "Bash", input: { command: `node skills/livrer/scripts/etat-du-lot.mjs ${tasklist} --gel S1` } }] } },
      { type: "assistant", message: { content: [{ type: "tool_use", name: "Edit", input: { file_path: join(racine, "a.mjs") } }] } },
    ]
      .map((ligne) => JSON.stringify(ligne))
      .join("\n"),
  );
  const finDuLot = () => finDeTour({ session_id: `test-${randomUUID()}`, cwd: racine, transcript_path: transcription, last_assistant_message: "S1 est verte." }, { CLAUDE_PROJECT_DIR: racine });
  assert.match(finDuLot().stderr, /the judge says LIVRABLE: close on `## Delivered — <screen>`/);
  rougir(racine, tasklist);
  assert.match(finDuLot().stderr, /the judge says: a · [^\n]*S1 rouge/);
  assert.equal(fin("## Bloqué — Pointage Tech\n\nLe contrat se contredit sur la pause.").status, 0);
  assert.equal(fin("Verdict    : BLOCK\nLe contrat se contredit sur la pause.").status, 2);
  assert.equal(fin("S2 est verte. Le rapport aura cette forme :\n\n```\n## Bloqué — <écran>\n```").status, 2);
});

test("après un LIVRÉ accepté, un tour hors livrer qui écrit du code n'exige pas de verdict", () => {
  const depot = mkdtempSync(join(tmpdir(), "garde-de-la-reponse-"));
  const transcription = join(depot, "session.jsonl");
  const lignes = [
    { type: "user", message: { content: "<command-message>counterproof:livrer</command-message>\n<command-name>/counterproof:livrer</command-name>" } },
    { type: "assistant", message: { content: [{ type: "text", text: RAPPORT_LIVRE }] } },
    { type: "user", message: { content: "ajoute une option à l'outil" } },
    { type: "assistant", message: { content: [{ type: "tool_use", name: "Edit", input: { file_path: join(depot, "scripts/outil.mjs") } }] } },
  ];
  writeFileSync(transcription, lignes.map((ligne) => JSON.stringify(ligne)).join("\n"));
  const fin = finDeTour({ session_id: `test-${randomUUID()}`, cwd: depot, transcript_path: transcription, last_assistant_message: "Option ajoutée." }, { CLAUDE_PROJECT_DIR: depot });
  assert.doesNotMatch(fin.stderr, /## Delivered|no task list|the judge says/);
});

test("sous livrer, un tour qui n'a écrit aucun code se clôt librement", () => {
  assert.equal(sousLivrer(["README.md"])("Le contrat est cadré.").status, 0);
});

test("l'audit juge les écritures du tour dans le dépôt, et ne se rejoue pas sur une relance", () => {
  const fin = depotDuTour({ "src/main.ts": "console.log(1);\n" }, TAUX);
  const bloque = fin("Le lot est vert : 4 tests passent.", { stop_hook_active: false });
  assert.equal(bloque.status, 2);
  assert.match(bloque.stderr, /no reader/);
  assert.equal(fin("Le lot est vert : 4 tests passent.", { stop_hook_active: true }).status, 0);
  const ailleurs = depotDuTour({ "src/main.ts": "console.log(1);\n" }, {});
  const transcription = join(tmpdir(), `audit-${randomUUID()}.jsonl`);
  transcrire(transcription, ["/ailleurs/src/a.ts"]);
  assert.equal(ailleurs("Le lot est vert.", { transcript_path: transcription }).status, 0);
});
