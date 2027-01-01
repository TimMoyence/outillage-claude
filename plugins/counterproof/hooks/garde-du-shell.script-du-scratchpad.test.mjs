import assert from "node:assert/strict";
import { mkdtempSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { passe, refuse } from "./essais-de-la-garde.mjs";
import { refusDuBreaker } from "./garde-du-breaker.mjs";

const S = realpathSync(mkdtempSync(join(tmpdir(), "script-")));
const DEPOT = fileURLToPath(new URL("..", import.meta.url)).replace(/\/$/, "");
const depuis = { racine: DEPOT, cwd: DEPOT };
const ecrire = (fichier, corps, delimiteur = "'E'") => `cat > ${fichier} <<${delimiteur}\n${corps}\nE\n`;
const ECRIT = "require('fs').writeFileSync('a', 'x')";
const OUVRE = "open('a', 'w').write('x')";

test("SOB-1 · un script du scratchpad s'écrit et se lance en un appel", () => {
  passe(
    [
      `${ecrire(`${S}/x.mjs`, ECRIT)}node ${S}/x.mjs`,
      `cat <<'E' > ${S}/x.mjs\n${ECRIT}\nE\nnode ${S}/x.mjs`,
      `${ecrire(`${S}/x.py`, OUVRE)}python3 ${S}/x.py > ${S}/x.log 2>&1; echo "EXIT=$?"`,
      `S=${S}; ${ecrire('"$S/x.py"', OUVRE)}python3 "$S/x.py"`,
      `cd ${S}\n${ecrire("x.py", OUVRE)}python3 -I x.py`,
      `${ecrire(`${S}/x.mjs`, ECRIT)}${ecrire(`${S}/d.json`, "{}")}node ${S}/x.mjs ${S}/d.json`,
      `${ecrire(`${S}/x`, `#!/usr/bin/env python3\n${OUVRE}`)}${S}/x`,
      `${ecrire(`${S}/x.mjs`, "console.log(1)")}node ${S}/x.mjs`,
      `${ecrire(`${S}/x.py`, OUVRE)}for i in 1 2; do python3 ${S}/x.py $i > ${S}/x.log; done; grep -c a ${S}/x.log | sort; cp ${S}/a ${S}/b`,
      `source .venv/bin/activate; ${ecrire(`${S}/x.py`, OUVRE)}python3 ${S}/x.py`,
    ],
    depuis,
  );
});

test("SOB-1 · un heredoc qui nourrit l'interpréteur ou un autre script reste refusé", () => {
  refuse(
    [
      `node - <<'E'\n${ECRIT}\nE`,
      `${ecrire("hooks/x.mjs", ECRIT)}node hooks/x.mjs`,
      `${ecrire(`${S}/x.sh`, "ls", "E")}bash ${S}/x.sh`,
      `node ${S}/x.mjs <<'E'\n${ECRIT}\nE`,
      `${ecrire(`${S}/x.mjs`, ECRIT)}node ${S}/x.mjs <<'E'\n${ECRIT}\nE`,
      `${ecrire(`${S}/m.txt`, "x")}bash ${S}/autre.sh`,
      `bash ${S}/x.sh\n${ecrire(`${S}/x.sh`, "ls")}`,
      `cat <<'E' | tee ${S}/x.mjs | node\n${ECRIT}\nE`,
      `${ecrire(`${S}/x.sh`, "ls")}bash ${S}/x.sh; bash ${S}/autre.sh`,
      `${ecrire(`${S}/x.sh`, "ls")}bash -c "$(cat ${S}/x.sh)"`,
      `${ecrire(`${S}/x.sh`, "ls")}bash < ${S}/x.sh`,
      `${ecrire(`${S}/x.mjs`, ECRIT)}node -e "${ECRIT}" ${S}/x.mjs`,
    ],
    /heredoc feeding an interpreter/,
    depuis,
  );
});

test("SOB-1 · un script shell écrit dans l'appel ne s'y lance pas, quel que soit son lanceur", () => {
  const x = ecrire(`${S}/x.sh`, "ls");
  const lanceurs = ["bash ", "sh ", "zsh ", "dash ", "/bin/bash ", "/bin/bash --norc ", "bash -euo pipefail ", "source ", "source -- ", ". ", "", "timeout 5 ", "chmod +x a; "];
  refuse(
    [
      ...lanceurs.map((lanceur) => `${x}${lanceur}${S}/x.sh`),
      `cd ${S}\n${ecrire("x.sh", "ls")}./x.sh`,
      `S=${S}; ${ecrire('"$S/x.sh"', "ls")}cd "$S" && ./x.sh`,
      `S=${S}; ${ecrire('"$S/x.sh"', "ls")}cd "$S" && . ./x.sh`,
      `F=${S}/x.sh; ${ecrire('"$F"', "ls")}chmod +x "$F"; "$F"`,
      `${ecrire(`${S}/x`, "#!/bin/bash\nls")}${S}/x`,
      `${ecrire(`${S}/x`, "#!/bin/bash -e node\nls")}${S}/x`,
      `${x}bash ${S}/y.sh ${S}/x.sh`,
      `${x}${ecrire(`${S}/x.py`, OUVRE)}python3 ${S}/x.py; ${S}/x.sh`,
      `${ecrire(`${S}/x.py`, OUVRE)}python3 ${S}/x.py; /bin/bash -c "ls"`,
      `${ecrire(`${S}/x.pl`, "1")}perl ${S}/x.pl`,
    ],
    /heredoc feeding an interpreter.+A shell script written in one call runs in the next/,
    depuis,
  );
});

test("SOB-1 · lire un fichier écrit dans l'appel n'est pas le lancer", () => {
  const ecrit = ecrire(`${S}/x.txt`, "a");
  passe(
    [
      `${ecrit}gh pr create --body "$(< ${S}/x.txt)"`,
      `${ecrit}echo "$(<${S}/x.txt)"`,
      `${ecrit}< ${S}/x.txt wc -l`,
      `${ecrit}> ${S}/x.txt`,
      `${ecrit}find ${S}/x.txt -size +1k`,
      `${ecrit}xargs -a ${S}/x.txt grep foo`,
      `${ecrit}grep bash ${S}/x.txt`,
      `${ecrit}sudo cp ${S}/x.txt ${S}/z.txt`,
      `${ecrit}git commit -F ${S}/x.txt -- a.ts`,
    ],
    depuis,
  );
  refuse(["/bin/bash <<'E-1'\ngit push --no-verify\nE-1"], /hooks are never bypassed|heredoc feeding an interpreter/, depuis);
});

test("SOB-1 · le breaker n'écrit toujours aucun heredoc", () => {
  assert.match(refusDuBreaker("counterproof:breaker", "Bash", { command: `${ecrire(`${S}/x.sh`, "ls")}bash ${S}/x.sh` }, DEPOT) ?? "", /heredoc/);
});
