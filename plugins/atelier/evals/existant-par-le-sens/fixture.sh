#!/usr/bin/env bash
set -euo pipefail

bash "$(dirname "$0")/../fixture.sh"

cat > src/ratios.mjs <<'JS'
export const partEnPourCent = (part, total) => (total === 0 ? null : Math.round((part / total) * 1000) / 10);
JS
cat > src/remise.mjs <<'JS'
import { partEnPourCent } from "./ratios.mjs";

export const remiseAccordee = ({ prixCatalogue, prixFacture }) => partEnPourCent(prixCatalogue - prixFacture, prixCatalogue);
JS
cat > test/remise.test.mjs <<'JS'
import assert from "node:assert/strict";
import { test } from "node:test";

import { remiseAccordee } from "../src/remise.mjs";

test("une remise de 15 sur 200 vaut 7,5 %", () => {
  assert.equal(remiseAccordee({ prixCatalogue: 200, prixFacture: 185 }), 7.5);
});
JS

git init -q
git add -A
git -c user.name=eval -c user.email=eval@exemple.invalid commit -q -m "base"

gitnexus analyze --index-only --embeddings 0 > /dev/null 2>&1
