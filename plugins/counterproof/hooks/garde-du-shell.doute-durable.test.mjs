import { mkdtempSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { passe, refuse } from "./essais-de-la-garde.mjs";

const S = realpathSync(mkdtempSync(join(tmpdir(), "neutres-")));
const DEPOT = fileURLToPath(new URL("..", import.meta.url)).replace(/\/$/, "");
const depuis = { racine: DEPOT, cwd: DEPOT };

test("SOB-9 · un cd ne lève pas le doute laissé par trap ou alias, et repeat est une boucle", () => {
  refuse(
    [
      `trap "cd ${DEPOT}" DEBUG; cd ${S}; ls > x.ts`,
      `alias ls="cd ${DEPOT}; ls"; cd ${S}; ls > x.ts`,
      `cd ${S}; repeat 2 do ls > x.ts; cd ${DEPOT}; done`,
      `cd ${S}; repeat 2 { ls > x.ts; cd ${DEPOT}; }`,
      `cd ${S}; repeat 1 { cd ${DEPOT}; }; ls > x.ts`,
    ],
    /redirection to `x\.ts`/,
    depuis,
  );
  passe([`source .venv/bin/activate; cd ${S}; ls > x.log`], depuis);
});
