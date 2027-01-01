import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { refusDuBreaker } from "./garde-du-breaker.mjs";

const CRITIQUES = ["counterproof:critique", "critique"];

test("DES-3 · le critique n'écrit rien", () => {
  for (const agent of CRITIQUES) {
    for (const outil of ["Edit", "Write", "MultiEdit", "NotebookEdit"]) assert.match(refusDuBreaker(agent, outil, { file_path: "a.vue" }) ?? "", /^the critique writes nothing/);
    for (const command of ["rm a.ts", "git add a.ts", "echo x > a.ts", "cat > a.ts <<'E'\nx\nE"]) assert.match(refusDuBreaker(agent, "Bash", { command }) ?? "", /^the critique is read-only/);
  }
  assert.match(refusDuBreaker("counterproof:breaker", "Write", {}) ?? "", /^the breaker writes nothing/);
});

test("DES-3 · le critique lit les captures", () => {
  for (const agent of CRITIQUES) {
    assert.equal(refusDuBreaker(agent, "Read", { file_path: "/private/tmp/telephone.png" }), null);
    assert.equal(refusDuBreaker(agent, "Bash", { command: "git status --short" }), null);
  }
  for (const agent of ["auto-critique", "critique-de-test"]) assert.equal(refusDuBreaker(agent, "Write", { file_path: "a.ts" }), null);
  const entete = readFileSync(new URL("../agents/critique.md", import.meta.url), "utf8").split("---")[1];
  assert.match(entete, /^tools: Read$/m);
  assert.match(entete, /^name: critique$/m);
});
