import { test } from "node:test";

import { passe, refuse } from "./essais-de-la-garde.mjs";

test("SOB-8 · une fonction déclarée dans un sous-shell ne fait pas planter la garde", () => {
  refuse(
    ["(f() { ls )cd /tmp; f; git push --no-verify", "( (f() { ls ) ) f; git push --no-verify", "(f() { ls ); (cd /tmp); f; git push --no-verify", "(f() { ls; }); f; git push --no-verify"],
    /the repository's hooks are never bypassed/,
  );
  passe(["(f() { bash ); ls; f", "(f() { ls; }; f)"]);
});
