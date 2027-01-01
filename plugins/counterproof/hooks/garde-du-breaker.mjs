#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { ecritureDuShell } from "./garde-du-shell.mjs";
import { lanceDirectement } from "./lancement.mjs";

const LECTEURS = /(?:^|:)(breaker|critique)$/;
const RENDU = {
  breaker: "a counterexample is reported (file, case, expected) and the session that dispatched it writes it.",
  critique: "its grid goes in its answer and the session that dispatched it writes it.",
};
const OUTILS_QUI_ECRIVENT = new Set(["Edit", "Write", "MultiEdit", "NotebookEdit"]);

export const refusDuBreaker = (agent, outil, entree, cwd) => {
  const lecteur = LECTEURS.exec(agent ?? "")?.[1];
  if (lecteur === undefined) return null;
  if (OUTILS_QUI_ECRIVENT.has(outil))
    return `the ${lecteur} writes nothing: ${RENDU[lecteur]}`;
  if (outil !== "Bash") return null;
  const ecriture = ecritureDuShell(String(entree.command ?? ""), cwd);
  return ecriture === null
    ? null
    : `the ${lecteur} is read-only: Bash serves to read and to run a targeted test, never to write (${ecriture}). ` +
        'A log goes into the scratchpad: `LOG=<scratchpad>/x.log; <command> > "$LOG" 2>&1; echo "EXIT=$?"`.';
};

function juger() {
  try {
    const entree = JSON.parse(readFileSync(0, "utf8"));
    const refus = refusDuBreaker(entree.agent_type, entree.tool_name, entree.tool_input ?? {}, entree.cwd);
    if (refus === null) return;
    process.stderr.write(`[garde-du-breaker] refused: ${refus}\n`);
    process.exitCode = 2;
  } catch (panne) {
    process.stderr.write(`[garde-du-breaker] refused: unreadable input (${panne})\n`);
    process.exitCode = 2;
  }
}

if (lanceDirectement(import.meta.url)) {
  juger();
}
