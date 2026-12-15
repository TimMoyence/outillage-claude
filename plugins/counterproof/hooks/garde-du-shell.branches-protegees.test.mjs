import assert from "node:assert/strict";
import { chmodSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import { PROFIL_GENERIQUE } from "./depots.mjs";
import { depotGit, git, passe, refuse } from "./essais-de-la-garde.mjs";
import { refusDuShell } from "./garde-du-shell.mjs";

const PROTEGEES = ["main", "production", "pre-production", "formation"];
const sur = (courante, { amont = null, prePush = true, protegees = PROTEGEES, ...autres } = {}) => ({
  etatDuPush: () => ({ courante, amont, protegees, prePush }),
  ...autres,
});

test("une branche de travail se pousse sans ordre dès que le pre-push du dépôt joue la suite", () => {
  passe(["git push", "git push -u origin fix/pause", "git push origin HEAD", "git push --force-with-lease origin fix/pause:fix/pause"], sur("fix/pause"));
  passe(["git push"], sur("fix/pause", { amont: "fix/pause" }));
});

test("sans pre-push, une branche de travail ne se pousse qu'enchaînée derrière la suite complète", () => {
  const sansHook = sur("fix/pause", { prePush: false });
  refuse(["git push -u origin fix/pause", "npm test; git push -u origin fix/pause"], /no pre-push hook: the full suite runs chained before the push/, sansHook);
  passe([`LOG=${tmpdir()}/s.log; npm test > "$LOG" 2>&1 && git push -u origin fix/pause`, "pnpm test && git push origin fix/pause"], sansHook);
});

test("une branche protégée, ou la branche par défaut d'origin, ne reçoit un push que sur l'ordre de l'humain", () => {
  const motif = /Tim pushes or approves the protected branches/;
  refuse(["git push"], motif, sur("fix/pause", { amont: "production" }));
  refuse(
    [
      "git push origin main",
      "git push origin HEAD:production",
      "git push origin fix/pause:pre-production",
      "git push origin +HEAD:refs/heads/formation",
      "git push origin --delete formation",
      "git push --all",
      "git push --mirror",
      "git push -o ci.skip origin main",
    ],
    motif,
    sur("fix/pause"),
  );
  refuse(["git push", "git push origin HEAD"], motif, sur("main"));
  refuse(["git push origin develop"], motif, sur("fix/pause", { protegees: [...PROTEGEES, "develop"] }));
  passe(["PUSH_DEMANDE=1 git push origin HEAD:production"], { ...sur("fix/pause"), demande: "ok pousse en production" });
  refuse(["PUSH_DEMANDE=1 git push origin main"], /does not ask for it/, { ...sur("fix/pause"), demande: "continue le chantier" });
});

test("une PR s'ouvre sans ordre : la fusion, elle, l'attend", () => {
  passe(["gh pr create --fill", "gh pr create --base production --fill"], { demande: "continue le chantier" });
  refuse(["gh pr merge 3 --squash"], /explicit request from Tim/);
});

test("la garde lit la branche, son amont, la branche par défaut d'origin et le pre-push du dépôt", () => {
  const origine = depotGit({ "a.txt": "a\n" });
  git(origine, "branch", "-M", "production");
  const depot = depotGit();
  git(depot, "remote", "add", "origin", origine);
  git(depot, "fetch", "-q", "origin");
  git(depot, "checkout", "-q", "-b", "fix/pause", "--track", "origin/production");
  git(depot, "remote", "set-head", "origin", "production");
  const jugeIci = (commande) => refusDuShell(commande, { racine: depot, cwd: depot, profil: PROFIL_GENERIQUE, humain: "Tim", processus: () => [], nonSuivies: () => [] });
  assert.match(jugeIci("git push") ?? "", /protected branches \(main, production, pre-production, formation\): a push to production/);
  assert.match(jugeIci("git push -u origin fix/pause") ?? "", /no pre-push hook/);
  const hook = join(depot, ".git", "hooks", "pre-push");
  writeFileSync(hook, "#!/bin/sh\nexit 0\n");
  chmodSync(hook, 0o755);
  assert.equal(jugeIci("git push -u origin fix/pause"), null);
  git(depot, "remote", "set-head", "origin", "--delete");
  git(depot, "checkout", "-q", "-b", "develop");
  git(depot, "update-ref", "refs/remotes/origin/develop", "HEAD");
  git(depot, "remote", "set-head", "origin", "develop");
  assert.match(jugeIci("git push origin develop") ?? "", /a push to develop/);
});
