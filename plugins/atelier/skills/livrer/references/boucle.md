# Carte, découpe, boucle

## Carte — borner

1. Index GitNexus frais : la ligne du graphe que donne le contexte de session ; en retard, sa commande part en arrière-plan, sans le demander ; absente, `gitnexus analyze --index-only --embeddings 0` (sans plafond : au-delà de 50 000 nœuds, le plafond par défaut saute les embeddings), après un `.gitnexusignore` qui réintègre ce que GitNexus écarte d'office et que le dépôt suit : `!fixtures/`, `!__tests__/`, `!__mocks__/`, `!cache/`, `!build/`, `!*.generated.*`. Chaque appel du MCP gitnexus porte `repo`, la racine du dépôt.
2. **Racines** : un `context` pour situer, un `impact` par racine à modifier, lu à `direct`.
3. **L'existant** : avant d'écrire un composant, un calcul, un port ou un faux, cherche celui qui existe par le sens, pas seulement par le nom (`query`, `git grep -n -w` du concept, du libellé, de l'`aria-label`, la mesure par forme de la passe finale). Trouvé, il se réutilise avec sa garde ; recopié une fois, il s'extrait.
4. **Écrivains et consommateurs** de chaque donnée ou composant touché : chacun entre au lot.
5. **Retrait ou renommage** : `findReferences` de l'outil LSP, puis `git grep -n -w <nom>` et chaque ancienne valeur littérale ; jamais tronqué par `head`.
6. `risk: UNKNOWN`, zéro appelant, ou un type, un composant, un hook, une injection : `findReferences` de l'outil LSP tranche, après un `hover` au même point, parce qu'à froid sa première réponse s'arrête aux fichiers déjà ouverts. Sans LSP, le `grep` croise avant de conclure.
7. **État de départ** : `git status --short`, les rouges présents dans `base.rouges_connus`, chacun devenant une step, celui d'une voisine compris : son fichier se relit juste avant l'édition.

## Découpe — la task list JSON

**Une task list par session.** Elle vit dans le dossier que fixe `.claude/livrer.md`, sinon dans `<dossier parent du dépôt>/<nom du dépôt>-<slug>.tasklist.json`, hors du dépôt. Ce qui n'y est pas n'existe pas. Une reprise reprend la task list ouverte que nomme le contexte de session au lieu d'en créer une autre. Une ligne = **un comportement observable** = un cycle complet ; trois à huit steps pour une petite feature, au-delà d'une quinzaine on scinde.

```json
{
  "lot": "slug", "depot": "<nom du dépôt>", "mode": "feature|bug|refactor",
  "contrat": { "references": [], "must": [], "must_not": [], "risques": [], "brainstorm": [], "valide": null, "critique": null },
  "carte": { "racines": [], "direct": [], "prod": [], "tests": [] },
  "base": { "sha": "", "rouges_connus": [] },
  "steps": [{
    "id": "S1", "must": "", "ref": "", "risques": [],
    "test": "<chemin du test> :: <titre>",
    "proprietes": null,
    "prod": ["<chemin>"],
    "cmd": "<commande ciblée de .claude/livrer.md>",
    "etat": "todo|rouge|vert|bloque", "sha_test": null, "avant": null, "preuve": null,
    "contre_preuve": null, "breaker": null
  }],
  "final": { "commandes": [], "audit": null, "breaker": null, "passes": 0 }
}
```

- Chaque step peut devenir verte seule ; sinon la découpe est fausse. Une step qui ne traverse qu'une couche technique n'est pas un comportement.
- Deux steps ne figent jamais le même fichier de test : `sha_test` est celui du fichier entier. Un cas ajouté après un contre-exemple va dans un fichier de test à lui.
- Un retrait de colonne ou de table vit dans la step qui répare tous ses lecteurs.
- `risques` de la step reprend ceux du contrat qu'elle touche (`MONEY`, `SECURITY`, `TENANT`, `AUDIT`, `PERSISTENCE`, `EXTERNAL`). Le juge exige, pour `MONEY`, un test de propriétés dans `proprietes`, et pour `MONEY`, `SECURITY` ou `TENANT`, un breaker CLEAR sur l'empreinte de la step.

## Boucle — une step à la fois

`S(n+1)` ne commence pas avant que `S(n)` porte sa preuve. Le breaker d'une step à risque tourne en arrière-plan pendant que la step suivante avance. Un travail en fond ne clôt jamais le tour : la step suivante, la carte ou les lectures de l'audit avancent, et l'attente seule passe par `Yield`.

1. **Écris le test.** Il parle produit : il monte l'écran, appelle le cas d'usage, joue la route. Ni forme de fichier, ni compteur, ni convention. Son nom porte `ref`. Chaque exemple de son `must` au contrat, `a_graver` de la confirmation compris, en est un cas. Une fonction publique que la step fait naître reçoit en plus sa petite spec, listée dans `carte.tests`, qui l'appelle sur ses cas limites. Un refus se grave par sa phrase entière, après le cas limite accepté ; une assertion de texte se borne à sa région ; une absence assertée s'accompagne d'une présence.
2. **Joue `cmd`** et exige le bon rouge : une assertion métier. Import, compilation, fixture ou timeout ne sont pas un rouge (un module neuf passe par un squelette exporté qui rend une valeur neutre). Les attendus viennent de la fixture ou du juge, jamais d'un calcul de tête. Un vert d'emblée en `feature` ou `bug` signale une découpe fausse ; quand le code précède le test, défais la ligne, constate le rouge, remets-la. En `refactor`, le test fige l'existant et il est vert.
3. **Gèle la step** : formatte, linte le test, liste dans `prod` chaque fichier que la step va créer ou modifier (un module neuf existe déjà sous la forme de son squelette exporté : hors `refactor`, le gel refuse un fichier absent), puis `ETAT <task list> --gel Sn`, qui écrit `sha_test` et photographie dans `avant` la production telle qu'elle est avant la step. Un fichier ajouté à `prod` plus tard demande de regeler.
4. **Le plus petit code de production** qui rend le test vert, puis linte les seuls fichiers `prod` de la step : un formatteur ou un `--fix` qui touche le test le fait bouger depuis son gel. Ni le test de la step, ni le seuil ou l'inventaire d'un test voisin ne bougent.
5. **Rejoue `cmd`** : le juge refuse un test qui a bougé depuis son gel, ce qui ramène en 1.
6. **Contre-preuve** : `ETAT <task list> --contre-preuve Sn` remet les fichiers `prod` de la step à leur état d'`avant`, rejoue `cmd`, restaure, et écrit `contre_preuve` avec la cause lue dans le journal. Elle ne dépend pas de git. Hors `refactor`, un rouge de chargement (`SyntaxError`, `ReferenceError`, export manquant, appel d'une liaison d'import absente, module introuvable, `error TS`) est refusé : le squelette ne tient pas, retour en 3. Une `TypeError` d'exécution n'est pas un chargement : elle passe comme cause inconnue. Un rouge d'assertion passe. Un rouge de cause inconnue passe aussi, mais il est écrit `cause: "inconnue"` : vérifie dans le journal qu'il vient bien de l'assertion de la règle, et le breaker le regarde. En `feature` et `bug`, le test doit rougir sans le code de la step ; s'il passe, il prouve autre chose que la règle : retour en 1. En `refactor`, il doit passer sur la base. La contre-preuve modifie l'arbre le temps d'un test ciblé : sur un arbre partagé, elle ne touche que des fichiers de la step.
7. **Step à risque** :
   - `MONEY` : un test de propriétés (fast-check) dans `proprietes` attaque bornes, zéro, négatif, arrondis et sommes qui se recoupent, vu rouge comme le test de la step ;
   - `MONEY`, `SECURITY`, `TENANT` : `ETAT --empreinte Sn`, puis `Agent(subagent_type: "atelier:breaker")`, qui tourne en arrière-plan, en mode step, avec la step, ses fichiers, son diff et cette empreinte. Son `CLEAR` s'écrit dans `step.breaker = { status, empreinte }` ; chaque test de son `absorption.tests`, occurrences comprises, devient une step, et ses `questions` partent dans un seul `AskUserQuestion`.
8. **`etat: "vert"` et `preuve`**, écrits dans le tour qui a joué la commande. La même `cmd` porte l'avant et l'après : `<cmd> : ROUGE avant le code, EXIT=<n≠0> sur <assertion> · CONTRE-PREUVE EXIT=<n> (<cause>) · VERT après le code, EXIT=0, n passed · <journal>` ; en `refactor`, `<cmd> : FIGÉ avant le code, EXIT=0 · CONTRE-PREUVE EXIT=0 · VERT après le code, EXIT=0, n passed · <journal>`.

Un code minimal qui contredit un `must` déjà vert révèle un contrat ambigu : retour au cadrage.
