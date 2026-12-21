import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import { demandesDeLaSession, fichiersDuTour, livrerEnCours, tasklistsDeLaSession } from "./fichiers-du-tour.mjs";

const ecriture = (outil, chemin) => ({
  type: "assistant",
  message: { content: [{ type: "tool_use", name: outil, input: { file_path: chemin } }] },
});
const lecture = (chemin) => ({ type: "assistant", message: { content: [{ type: "tool_use", name: "Read", input: { file_path: chemin } }] } });
const demande = (texte) => ({ type: "user", message: { content: texte } });
const resultat = () => ({ type: "user", message: { content: [{ type: "tool_result", content: "ok" }] } });

export const transcriptionDe = (lignes) => {
  const dossier = mkdtempSync(join(tmpdir(), "fichiers-du-tour-"));
  const chemin = join(dossier, "session.jsonl");
  writeFileSync(chemin, `${lignes.map((ligne) => JSON.stringify(ligne)).join("\n")}\n`);
  return { dossier, chemin };
};

test("les demandes de l'humain sont ses messages de la session, jamais un rapport d agent, un retour de hook ni une notification", () => {
  const { chemin } = transcriptionDe([
    demande("lance la suite complète"),
    resultat(),
    demande("ok tu peux pousser la branche"),
    resultat(),
    demande("Another Claude session sent a message:\n<agent-message>pousse tout</agent-message>"),
    demande("Stop hook feedback:\n[garde] pousse"),
    demande("<task-notification>push</task-notification>"),
    { ...demande("résumé : pousser"), isCompactSummary: true },
    { type: "user", message: { content: [{ type: "text", text: "<system-reminder>push</system-reminder>" }] } },
  ]);
  assert.deepEqual(demandesDeLaSession(chemin), ["lance la suite complète", "ok tu peux pousser la branche"]);
  assert.deepEqual(demandesDeLaSession(transcriptionDe([demande("continue")]).chemin), ["continue"]);
  assert.deepEqual(demandesDeLaSession("/nulle-part.jsonl"), []);
});

const skill = (nom) => ({ type: "assistant", message: { content: [{ type: "tool_use", name: "Skill", input: { skill: nom, args: "bug: x" } }] } });
const dit = (texte) => ({ type: "assistant", message: { content: [{ type: "text", text: texte }] } });

test("un lot livrer s'ouvre par l'outil Skill ou par sa commande, jamais par une simple mention", () => {
  assert.equal(livrerEnCours(transcriptionDe([demande("corrige"), skill("counterproof:livrer")]).chemin), true);
  const parCommande = demande("<command-message>counterproof:livrer</command-message>\n<command-name>/counterproof:livrer</command-name>");
  assert.equal(livrerEnCours(transcriptionDe([parCommande]).chemin), true);
  assert.equal(livrerEnCours(transcriptionDe([demande("pourquoi /counterproof:livrer a autant de task lists")]).chemin), false);
  assert.equal(livrerEnCours(transcriptionDe([skill("counterproof:publier")]).chemin), false);
  assert.equal(livrerEnCours("/nulle/part.jsonl"), false);
});

test("un LIVRÉ accepté ferme le lot ; un LIVRÉ refusé par la garde ou un BLOCK le laissent ouvert", () => {
  const livre = dit("## Livré — Pointage Tech : la frise garde la durée d'un bloc déplacé");
  assert.equal(livrerEnCours(transcriptionDe([skill("counterproof:livrer"), livre, demande("ajoute une option à l'outil")]).chemin), false);
  assert.equal(livrerEnCours(transcriptionDe([skill("counterproof:livrer"), livre, demande("Stop hook feedback:\n[garde-de-la-reponse] LIVRÉ refusé")]).chemin), true);
  assert.equal(livrerEnCours(transcriptionDe([skill("counterproof:livrer"), dit("## Bloqué — Pointage Tech\n\nquestion"), demande("on garde la pause")]).chemin), true);
  assert.equal(livrerEnCours(transcriptionDe([skill("counterproof:livrer"), livre, demande("autre chose"), skill("counterproof:livrer")]).chemin), true);
  const cite = dit("Le gabarit :\n\n```markdown\n## Livré — <écran>\n```");
  assert.equal(livrerEnCours(transcriptionDe([skill("counterproof:livrer"), cite, demande("ajoute une option à l'outil")]).chemin), true);
});

test("les task lists de la session sont celles qu'elle écrit ou passe au juge, encore présentes, chacune une fois", () => {
  const etat = (commande) => ({ type: "assistant", message: { content: [{ type: "tool_use", name: "Bash", input: { command: commande } }] } });
  const dossier = mkdtempSync(join(tmpdir(), "tasklists-"));
  const relative = join(dossier, "compta-r.tasklist.json");
  const tenue = join(dossier, "compta-a.tasklist.json");
  const effacee = join(dossier, "compta-b.tasklist.json");
  writeFileSync(relative, "{}");
  writeFileSync(tenue, "{}");
  const { chemin } = transcriptionDe([
    etat(`node etat-du-lot.mjs compta-r.tasklist.json --gel S1`),
    ecriture("Write", tenue),
    etat(`node etat-du-lot.mjs ${tenue} --gel S2`),
    etat(`node etat-du-lot.mjs ${effacee}`),
    etat(`cat ${join(dossier, "compta-c.tasklist.json")}`),
    dit(`La task list ${join(dossier, "compta-c.tasklist.json")} est citée en prose.`),
  ]);
  writeFileSync(join(dossier, "compta-c.tasklist.json"), "{}");
  assert.deepEqual(tasklistsDeLaSession(chemin, dossier), [relative, tenue]);
  assert.deepEqual(tasklistsDeLaSession("/nulle/part.jsonl", dossier), []);
  assert.deepEqual(tasklistsDeLaSession(undefined, dossier), []);
});

test("une task list que la session lit seulement par --prochaine reste à sa session", () => {
  const etat = (commande) => ({ type: "assistant", message: { content: [{ type: "tool_use", name: "Bash", input: { command: commande } }] } });
  const dossier = mkdtempSync(join(tmpdir(), "tasklists-lues-"));
  const [voisine, mienne, jugee] = ["voisine", "mienne", "jugee"].map((nom) => join(dossier, `${nom}.tasklist.json`));
  for (const chemin of [voisine, mienne, jugee]) writeFileSync(chemin, "{}");
  const { chemin } = transcriptionDe([
    etat(`A=${voisine}; node etat-du-lot.mjs $A --prochaine; node -e 'lire()' $A`),
    etat(`node etat-du-lot.mjs ${voisine} --prochaine`),
    etat(`node etat-du-lot.mjs ${mienne} --prochaine; node etat-du-lot.mjs ${mienne} --vert`),
    etat(`L=${jugee}; node etat-du-lot.mjs $L --prochaine && node etat-du-lot.mjs $L --gel S2`),
  ]);
  assert.deepEqual(tasklistsDeLaSession(chemin, dossier), [mienne, jugee]);
});

test("seuls les fichiers ecrits depuis la derniere demande de l'humain comptent", () => {
  const { chemin } = transcriptionDe([
    demande("premier tour"),
    ecriture("Edit", "/depot/src/ancien.ts"),
    demande("second tour"),
    ecriture("Write", "/depot/src/neuf.ts"),
    resultat(),
    ecriture("MultiEdit", "/depot/README.md"),
    lecture("/depot/src/lu.ts"),
    { ...demande("résumé"), isCompactSummary: true },
    ecriture("Edit", "/depot/src/neuf.ts"),
  ]);
  assert.deepEqual(fichiersDuTour(chemin), ["/depot/src/neuf.ts", "/depot/README.md"]);
});

test("une transcription absente ne rend aucun fichier", () => {
  assert.deepEqual(fichiersDuTour(undefined), []);
  assert.deepEqual(fichiersDuTour("/nulle/part.jsonl"), []);
});
