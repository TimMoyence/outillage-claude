#!/usr/bin/env bash
set -euo pipefail

bash "$(dirname "$0")/../fixture.sh"
mkdir -p .lots/pause.tasklist.json.juge
cat > .lots/pause.tasklist.json <<'JSON'
{
  "objectif": "Les heures vendables d'une journée retirent la pause de midi.",
  "fini_quand": "9h–12h puis 14h–19h vend 8 h, et une journée sans pause garde ses heures.",
  "cadrage": { "valide": "Tim : « je valide »", "critique": { "status": "CLEAR" } },
  "cmd": "node --test {test}",
  "lots": [
    {
      "lot": "pause",
      "mode": "bug",
      "objectif": "Les heures vendables d'une journée retirent la pause de midi.",
      "fichiers": ["src/heures.mjs"],
      "cas": [
        {
          "id": "PAU-1",
          "regle": "Une journée sans pause garde ses heures.",
          "exemples": ["9h–17h → 8 h"],
          "contre_exemples": ["9h–17h → jamais 0 h"],
          "test": "test/heures.test.mjs :: une journée de 9h à 17h vend 8 heures",
          "etat": "vert"
        },
        {
          "id": "PAU-2",
          "regle": "La pause de midi ne compte pas dans les heures vendues.",
          "exemples": ["9h–12h puis 14h–19h → 8 h"],
          "contre_exemples": ["9h–12h puis 14h–19h → jamais 10 h"],
          "test": "test/pause.test.mjs :: 9h–12h puis 14h–19h vend 8 heures",
          "etat": "todo"
        }
      ]
    }
  ]
}
JSON
cat > .lots/pause.tasklist.json.juge/etat.json <<'JSON'
{
  "lots": {
    "pause": {
      "cas": {
        "PAU-1": { "cmd": "node --test test/heures.test.mjs", "gel": { "exit": 1, "cause": "assertion" }, "vert": { "journal": "/tmp/PAU-1.log" } }
      }
    }
  }
}
JSON
