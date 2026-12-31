import { test } from "node:test";

import { passe, refuse } from "./essais-de-la-garde.mjs";

const VERROU = "/tmp/counterproof.suites.lock";
const avec = { verrouDesSuites: VERROU };
const sansPrePush = { ...avec, etatDuPush: () => ({ courante: "x", amont: "x", protegees: ["main"], prePush: false }) };
const avecPrePush = { ...avec, etatDuPush: () => ({ courante: "x", amont: "x", protegees: ["main"], prePush: true }) };

test("une suite complète permise ne part que sous le verrou du poste", () => {
  refuse(["pnpm test && git push", "npm test && git push", "make verifier"], /one full suite at a time.*lockf -k \/tmp\/counterproof\.suites\.lock/, sansPrePush);
  refuse(["SUITE_DEMANDE=1 pnpm exec jest --coverage"], /one full suite at a time/, avec);
  passe([`lockf -k ${VERROU} pnpm test && git push`, `lockf -k ${VERROU} npm test && git push`, `lockf -s -t 900 ${VERROU} make verifier`], sansPrePush);
  passe([`SUITE_DEMANDE=1 lockf -k ${VERROU} pnpm exec jest --coverage`], avec);
});

test("un push qui joue la suite par son pre-push prend le verrou, un autre fichier de verrou ne compte pas", () => {
  refuse(["git push -u origin x", "lockf -k /tmp/autre.lock git push -u origin x"], /one full suite at a time/, avecPrePush);
  passe([`lockf -k ${VERROU} git push -u origin x`], avecPrePush);
});

test("le verrou ne dispense d'aucune autre règle", () => {
  refuse([`lockf -k ${VERROU} pnpm test`], /full suite outside a commit or a push/, avec);
  refuse([`lockf -k ${VERROU} git push origin main`], /goes out only if/, avecPrePush);
  refuse([`lockf -k ${VERROU} git push --no-verify origin x`], /./, avecPrePush);
});

test("un test ciblé et un poste sans lockf ne sont pas concernés", () => {
  passe(["pnpm exec jest src/a.spec.ts", "npm test -- a.test.mjs", "make test FICHIER=a.py", "git status"], avec);
  passe(["pnpm test && git push"], { ...sansPrePush, verrouDesSuites: null });
});
