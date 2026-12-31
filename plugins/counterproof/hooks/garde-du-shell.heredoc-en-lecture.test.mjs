import { test } from "node:test";

import { passe, refuse } from "./essais-de-la-garde.mjs";

const python = (corps) => `python3 -I - <<'E'\n${corps}\nE`;
const node = (corps) => `node - <<'E'\n${corps}\nE`;

test("un heredoc qui ne fait que lire ou calculer passe", () => {
  passe([
    python("import json\nd = json.load(open('a.json'))\nprint(len(d))"),
    python("for l in open('a.log', errors='replace'):\n    print(l.replace('a', 'b'))"),
    python("import sys\nsys.stdout.write('x')"),
    node("const { readFileSync } = require('node:fs');\nconsole.log(/a(b)/.exec(readFileSync('a.txt', 'utf8')));"),
    "cat <<'E' | python3\nprint(1)\nE",
  ]);
});

test("un heredoc qui écrit, supprime, lance un programme ou joint le réseau reste refusé", () => {
  refuse(
    [
      python("open('a.ts', 'w').write('x')"),
      python("open(os.path.join(a, b), mode='a')"),
      python("from pathlib import Path\nPath('a').write_text('x')"),
      python("import json\njson.dump({}, f)"),
      python("import os\nos.remove('a')"),
      python("import shutil\nshutil.rmtree('a')"),
      python("import subprocess\nsubprocess.run(['git', 'push'])"),
      python("print('x', file=f)"),
      python("exec(code)"),
      python("import sqlite3"),
      node("require('fs').writeFileSync('a', 'x')"),
      python("import os\nos.makedirs('a')"),
      python("from os import remove as r\nr('a')"),
      python("from pathlib import Path\nPath('a').replace('b')"),
      python("import zipfile\nzipfile.ZipFile('a').extractall()"),
      node("require('fs').createWriteStream('a')"),
      node("process.kill(1)"),
      node("require('fs').rmSync('a')"),
      node("require('child_process').execSync('ls')"),
      node("await fetch('https://x.fr', { method: 'POST' })"),
    ],
    /heredoc feeding an interpreter/,
  );
});

test("un shell nourri par heredoc, un délimiteur sans guillemets ou un heredoc sans fin restent refusés", () => {
  refuse(["bash -s <<'E'\nls\nE", "python3 - <<E\nprint(1)\nE", "python3 - <<'E'\nprint(1)"], /heredoc feeding an interpreter/);
  refuse([`sed -i '' 's/a/b/' a.ts; ${python("print(1)")}`], /file modification through the shell/);
});
