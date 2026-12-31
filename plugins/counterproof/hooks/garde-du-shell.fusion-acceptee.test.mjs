import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import { passe, refuse } from "./essais-de-la-garde.mjs";
import { reponsesDepuisLaDemande } from "./fichiers-du-tour.mjs";

const QUESTION = "La PR #386 est prête, tous ses contrôles sont verts. Qui la fusionne ?";
const options = (reponse, question = QUESTION) => ({ demande: "continue", reponses: [{ question, reponse }] });

test("une fusion part quand l'humain choisit de fusionner la PR nommée par la question", () => {
  passe(["MERGE_DEMANDE=1 gh pr merge 386 --squash"], options("Fusionner la PR 386 (Recommandé)"));
  passe(["MERGE_DEMANDE=1 gh pr merge 386 --squash"], options("Fusionner maintenant"));
  passe(["MERGE_DEMANDE=1 gh pr merge https://github.com/x/y/pull/386 --squash"], options("Oui, fusionne"));
  passe(["MERGE_DEMANDE=1 gh pr merge 386"], options("Merge it"));
});

test("une réponse qui ne choisit pas la fusion, ou nomme une autre PR, ne l'autorise pas", () => {
  for (const reponse of ["Toi, maintenant", "Attendre avant de fusionner", "Ne pas fusionner", "Fusionner plus tard", "Merge later", "Fusionner la PR 385"])
    refuse(["MERGE_DEMANDE=1 gh pr merge 386"], /does not ask for it/, options(reponse));
  refuse(["MERGE_DEMANDE=1 gh pr merge 38"], /does not ask for it/, options("Fusionner"));
  refuse(["MERGE_DEMANDE=1 gh pr merge"], /does not ask for it/, options("Fusionner"));
  refuse(["MERGE_DEMANDE=1 gh pr merge 386"], /does not ask for it/, options("Fusionner", "Que fait-on de la branche ?"));
  refuse(["MERGE_DEMANDE=1 gh pr merge 386 --admin"], /--admin/, options("Fusionner"));
  refuse(["gh pr merge 386"], /explicit request/, options("Fusionner"));
});

test("le refus nomme l'option à proposer", () => {
  refuse(["gh pr merge 386"], /AskUserQuestion.*option.*merge/i, { demande: "continue", reponses: [] });
});

test("seules comptent les réponses données depuis le dernier message de l'humain", () => {
  const chemin = join(mkdtempSync(join(tmpdir(), "reponses-")), "t.jsonl");
  const humain = (texte) => ({ type: "user", message: { content: texte } });
  const repond = (question, reponse) => ({
    type: "user",
    message: { content: [{ type: "tool_result", tool_use_id: "a", content: "ok" }] },
    toolUseResult: { questions: [{ question }], answers: { [question]: reponse } },
  });
  const lire = (lignes) => {
    writeFileSync(chemin, lignes.map((ligne) => JSON.stringify(ligne)).join("\n"));
    return reponsesDepuisLaDemande(chemin);
  };
  assert.deepEqual(lire([humain("livre"), repond(QUESTION, "Fusionner")]), [{ question: QUESTION, reponse: "Fusionner" }]);
  assert.deepEqual(lire([humain("livre"), repond(QUESTION, "Fusionner"), humain("attends")]), []);
  assert.deepEqual(lire([humain("livre"), repond(QUESTION, "Fusionner"), humain("<task-notification>x</task-notification>")]).length, 1);
  assert.deepEqual(reponsesDepuisLaDemande("/absent.jsonl"), []);
});
