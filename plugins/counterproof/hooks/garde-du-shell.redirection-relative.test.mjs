import assert from "node:assert/strict";
import { mkdtempSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { passe, refuse } from "./essais-de-la-garde.mjs";
import { refusDuBreaker } from "./garde-du-breaker.mjs";

const S = realpathSync(mkdtempSync(join(tmpdir(), "redirection-")));
const DEPOT = fileURLToPath(new URL("..", import.meta.url)).replace(/\/$/, "");
const depuis = { racine: DEPOT, cwd: DEPOT };
const breaker = (command) => refusDuBreaker("counterproof:breaker", "Bash", { command }, DEPOT);

test("SOB-2 · une redirection relative suit le cd", () => {
  passe(
    [
      `cd ${S} && node m.mjs > m.log 2>&1`,
      `cd ${S}\ncat > m.txt <<'E'\nx\nE`,
      `cd ${S} && { node a.mjs; node b.mjs; } > m.log`,
      `cd ${S}; for n in 1 2; do node m.mjs $n; done > m.log`,
      `cd ${S}; for n in 1 2; do node m.mjs $n > m-$n.log; done`,
      `(cd ${S} && node m.mjs > m.log)`,
      `echo a >| ${S}/x.log`,
      `cd $INCONNU && echo a > ${S}/x.log`,
      `source ${S}/env && cd ${S}; echo a > ${S}/x.log`,
    ],
    depuis,
  );
  passe(["echo a > m.log", "node m.mjs >> m.log 2>&1"], { racine: DEPOT, cwd: S });
});

test("SOB-2 · une redirection relative qui peut tomber dans le dépôt reste refusée", () => {
  refuse(
    [
      `cd ${S} && cd ${DEPOT} && echo a > x.ts`,
      "cd hooks && echo a > x.ts",
      `cd ${S} && echo a > ${relative(S, DEPOT)}/x.ts`,
      "cd $INCONNU && echo a > x.ts",
      `S=${S}; cd "$S" && echo a > x.ts`,
      `cd ${S}/absent ; echo a > x.ts`,
      `(cd ${S}); echo a > x.ts`,
      `cd ${S} || cd ${DEPOT} ; echo a > x.ts`,
      `cd ${S} && pushd ${DEPOT} && echo a > x.ts`,
      `cd ${S} && popd && echo a > x.ts`,
      `cd ${S} && cd - && echo a > x.ts`,
      `cd ${S} && eval "cd ${DEPOT}" && echo a > x.ts`,
      `cd ${S} && source env.sh && echo a > x.ts`,
      `cd ${S} && . ./env.sh && echo a > x.ts`,
      `{ cd ${S}; } > x.ts`,
      `f() { cd ${S}; }; f > x.ts`,
      `test -f absent && cd ${S}; echo a > x.ts`,
      `echo "$(cd ${S})" > x.ts`,
    ],
    /redirection to `[^`]*x\.ts`/,
    depuis,
  );
  refuse(["echo a >| hooks/x.ts", "echo a &> hooks/x.ts", "echo a >> hooks/x.ts", "echo a >& hooks/x.ts"], /redirection to `hooks\/x\.ts`/, depuis);
});

test("SOB-2 · un fichier sourcé ne fait pas refuser le git qui suit", () => {
  passe(["source .venv/bin/activate && git add hooks/graphe.mjs"], depuis);
});

test("SOB-2 · le breaker lit les redirections dans le même dossier", () => {
  assert.equal(breaker(`cd ${S} && node m.mjs > m.log`), null);
  assert.match(breaker("node m.mjs > m.log") ?? "", /redirection to m\.log/);
  assert.match(breaker(`cd ${S} && cd ${DEPOT} && node m.mjs > m.log`) ?? "", /redirection to m\.log/);
  assert.match(breaker("echo a >| hooks/x.ts") ?? "", /redirection to hooks\/x\.ts/);
});
