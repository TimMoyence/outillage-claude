# Prompter : un prompt par cas

Chaque gabarit ne dit que ce que la skill ne peut pas savoir : ce qui change, la valeur vue, ce que tu as déjà tranché, et quand c'est fini. Le reste (contrat, questions, tests rouges, breaker, rapport) est le travail de la skill : le répéter coûte sans rien apporter (pattern 6). Les numéros `← n` renvoient au tableau [Les patterns et leur preuve](#les-patterns-et-leur-preuve).

## Ce qui ne s'écrit plus

- « vérifie à 360 », « sois sûr à 100 % », « compare plusieurs approches », « réfléchis bien », « c'est pas notre niveau » : le coût est multiplié pour un succès comparable (9). Pour plus de réflexion, monte `/effort` ou écris `ultrathink` sur un seul tour (11).
- « double-check », « vérifie à la fin » (10) ; « fais-moi d'abord un plan », « tiens-moi au courant à chaque étape » (21) ; « tu es un expert », un pourboire, une menace (19) ; des majuscules, un « jamais » sans portée ni raison (12).
- **Une hypothèse s'écrit comme telle** : « je crois que… ». Parmi les marqueurs annotés de l'étude 2608.01347, l'hypothèse non étayée est le seul lié à l'échec.
- **Une passation se pointe** (chemin, artefact). Si tu la colles, elle va en haut et la demande en dernier (18).
- **Valider, c'est nommer l'action** : « Oui, pousse `feat/conges` et ouvre la PR », plutôt qu'un simple « go » (13).

## Avec livrer

`/counterproof:livrer` prend trois formes d'argument : une référence produit (feature), `bug: <symptôme>`, `refactor: <zone>` ([SKILL.md:19](plugins/counterproof/skills/livrer/SKILL.md)).

### Feature

```text
/counterproof:livrer <écran> — <ce qui change pour l'utilisateur, en une ligne>. [Image #1]   ← 1
1. <un comportement observable par ligne>                    ← chaque ligne reçoit sa puce au rapport
2. …
Déjà tranché : <la règle métier que tu as décidée>.          ← une question de moins au brainstorm
Classe à chercher : <le défaut décrit comme une famille>.     ← 15
Fini quand : <ce que l'utilisateur voit, oui ou non>.        ← 2, 3
```

Exemple. Avant : « Pourquoi le bouton augmenter les salaires est en plein milieu de l'écran au lieu d'être en haut avec les autres boutons ? (…) corrige ces trois erreurs, ensuite pars à la chasse à toutes les erreurs similaires. »

```text
/counterproof:livrer Salariés — la barre d'actions et le tableau suivent les autres écrans. [Image #1]
1. « Augmenter les salaires » rejoint « Ajouter un salarié » dans la barre d'actions, en haut.
2. Les libellés suivent une seule casse, celle des autres écrans.
3. « Coût employeur mensuel » prend la largeur de son contenu ; l'en-tête « Taux » devient « Tx ».
Classe à chercher : bouton d'écran hors de la barre, casse mixte, colonne plus large que son contenu.
Fini quand : à 375 et 1 280 px, aucun texte ne sort de sa cellule.
```

Chaque ligne numérotée devient une puce du rapport ([SKILL.md:71](plugins/counterproof/skills/livrer/SKILL.md)) : une ligne par comportement, jamais deux idées sur une ligne.

### Bug

```text
/counterproof:livrer bug: <écran> — <le symptôme, en chiffres>.
Vu : <l'entrée exacte> → <ce que l'écran affiche> au lieu de <l'attendu>.                     ← 2
Je valide ce contrat : <l'entrée> donne <l'attendu> ; <le cas voisin> garde <sa valeur>.      ← 13
Je crois que <la cause supposée>.                                                              ← hypothèse marquée
```

Exemple, celui du cas d'éval `bug-pause` :

```text
/counterproof:livrer bug: heures vendables — la pause de midi n'est pas retirée.
Vu : ouvert 9h–12h puis 14h–19h, l'écran affiche 10 h au lieu de 8 h.
Je valide ce contrat : 9h–12h puis 14h–19h vend 8 h ; une journée sans pause garde ses heures.
```

- La valeur vue est la ligne qui compte : livrer reproduit le bug à cette valeur, puis le cherche comme une classe dans toute l'application ([cadrage.md:19](plugins/counterproof/skills/livrer/references/cadrage.md)). Inutile d'écrire « cherche les erreurs similaires ».
- « Je valide ce contrat : … » saute la question de validation : un contrat que ton message énonce et valide est cité tel quel ([cadrage.md:24](plugins/counterproof/skills/livrer/references/cadrage.md)). Le breaker le critique quand même.
- Pas de « Fini quand » : pour un bug, c'est le contrat.

### Refactor

```text
/counterproof:livrer refactor: <zone> — <ce qui change dans le code>.
Ce code est le tien, sa conception t'appartient.             ← 14
Fini quand : <une mesure : une seule fonction, aucun doublon de la même règle, dossier sous n entrées>.   ← 2
```

Exemple :

```text
/counterproof:livrer refactor: calcul des congés — une seule fonction compte les jours ouvrés.
Ce code est le tien, sa conception t'appartient.
Fini quand : le back et le front lisent ce compte par le contrat généré, et l'ancienne fonction n'a plus de lecteur.
```

Le comportement visible est le contrat ; livrer le gèle vert avant de toucher au code ([cadrage.md:38](plugins/counterproof/skills/livrer/references/cadrage.md)). Inutile de l'écrire. « Ce code est le tien » ne va que dans un refactor : il coûte 70 à 80 % de tokens en plus et amène des changements non demandés.

### Run sans toi

Ajoute à la feature ou au bug, après le contrat validé :

```text
Pour chaque question que le breaker pose, je valide la réponse qu'il recommande.
```

C'est la forme du cas d'éval `bug-pause` ([case.yaml](plugins/counterproof/evals/bug-pause/case.yaml)). Une règle produit absente ou contradictoire bloque quand même le lot, par une question ([SKILL.md:82](plugins/counterproof/skills/livrer/SKILL.md)).

### Reprise

```text
Reprends la task list ouverte de <écran>.
```

Après une compaction ou un plantage, le démarrage de session réinjecte les task lists ouvertes avec leur phase et leur prochaine étape. Rien d'autre à écrire.

## Les autres skills

| Cas | Prompt | Ce que tu ajoutes, et pourquoi |
|---|---|---|
| Installer dans un dépôt | `/counterproof:init`, puis : « L'arbre de travail est partagé par plusieurs sessions ; Stryker attend une demande nommée. GitNexus : oui. » | Les réponses aux questions produit qu'init pose ([init/SKILL.md:29](plugins/counterproof/skills/init/SKILL.md), [:43](plugins/counterproof/skills/init/SKILL.md)) |
| Vérifier l'installation | `/counterproof:init --verifier` | Rien : la sortie est `DERIVE=0` ou la liste des écarts |
| Cartographier | `/counterproof:cartographier Notes de frais`, puis : « Déjà tranché : un salarié ne valide jamais sa propre note ; un manager ne valide que celles de son équipe. » | Les attendus que le code ne tranche pas ; chacun serait sinon une question ([cartographier/SKILL.md:42](plugins/counterproof/skills/cartographier/SKILL.md)) |
| Publier | `/counterproof:publier feat/conges`, puis : « Oui, pousse `feat/conges` et ouvre la PR vers main. » | Le push ne part que sur ton dernier message (13, [publier/SKILL.md:3](plugins/counterproof/skills/publier/SKILL.md)). Sans cette phrase : inventaire, e-mail, et l'état local (SHA, avance) |
| Ranger | `/counterproof:ranger src/domaine/paie — découpe par sujet : bulletin, cotisations, absences.` | Les sujets, si tu les connais ; un dossier se découpe par sujet, pas par type de fichier ([ranger/SKILL.md:8](plugins/counterproof/skills/ranger/SKILL.md)) |
| Mémoire | `/counterproof:memoire retiens : <préférence>, parce que <raison>.` ou `/counterproof:memoire revue des transcripts` | La raison : la skill place le fait sur le plus bas échelon qui le tient, test, hook, skill puis note ([memoire/SKILL.md:18](plugins/counterproof/skills/memoire/SKILL.md)) |

## Sans skill

### Une question, un bilan, un audit

Une question (« pourquoi… ») se répond en lisant ; le défaut qu'elle révèle devient l'argument d'un livrer ([SKILL.md:19](plugins/counterproof/skills/livrer/SKILL.md)).

```text
Lecture seule : ne modifie aucun fichier. Question : <pourquoi… | qu'est-ce qui est livrable aujourd'hui dans <dépôt> ?>
Sources : <suivi des tâches>, git log depuis le <jj/mm>, <commande de vérification>.    ← 18
Réponse : un tableau <élément> → état prouvé (commande, EXIT) → ce qui manque. Une page.  ← 3
Chaque manque devient une ligne « /counterproof:livrer … » prête à lancer.
```

### Une revue

```text
Lecture seule. Relis <le diff, la PR n°> pour la correction et la sécurité ; ignore le style.        ← 17
Rapporte chaque défaut, même incertain, avec fichier:ligne et le scénario qui le déclenche ; je filtre.
```

« Ne rapporte que le grave » est suivi à la lettre et cache le reste (17).

### Feature, bug ou refactor sans livrer

Garde le gabarit de livrer sans la commande, puis ajoute ce que la skill et ses hooks faisaient à ta place :

```text
Avant de coder, liste les choix d'interprétation que tu fais et confronte chacun à la demande.    ← 5
Écris d'abord le test de chaque ligne ; montre-le rouge sur son assertion avant le code.          ← le gel de livrer
Preuve : <commande ciblée> finit sur EXIT=0 ; montre la commande et sa sortie.                   ← 3
Une fois vert, un agent à part, en lecture seule, cherche le plus petit contre-exemple.            ← 16, le breaker
Demande-moi avant de <action nommée>, parce que <raison>.                                        ← 12, 13
[/goal <condition vérifiable>]                                                                   ← pour un run long, sans toi
```

Exemple, le même bug :

```text
bug: heures vendables — la pause de midi n'est pas retirée.
Vu : ouvert 9h–12h puis 14h–19h, l'écran affiche 10 h au lieu de 8 h.
Attendu : 9h–12h puis 14h–19h vend 8 h ; une journée sans pause garde ses heures.
Cherche la même erreur partout où des plages horaires s'additionnent.
Avant de coder, liste les choix d'interprétation que tu fais et confronte chacun à la demande.
Écris d'abord le test « 9h–12h puis 14h–19h vend 8 h » ; montre-le rouge sur son assertion avant le code.
Preuve : pnpm vitest run src/heures finit sur EXIT=0 ; montre la commande et sa sortie.
Une fois vert, un agent à part, en lecture seule, cherche le plus petit contre-exemple.
Demande-moi avant de modifier la table des horaires, parce qu'elle sert à la facturation.
```

Sans livrer, la ligne « Cherche la même erreur » revient : plus rien ne la cherche à ta place.

## Les patterns et leur preuve

Niveau de preuve : **É** pour une étude qui mesure, **A** pour Anthropic (mesuré en interne, sur le modèle nommé), **E** pour un autre éditeur, **P** pour un praticien.

| # | Pattern | Ce qui est mesuré | | Source |
|---|---|---|---|---|
| 1 | Donner la spécification complète au départ, puis laisser tourner | Opus 5 « performs best when given the complete task specification up front » | A | [Opus 5](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-opus-5) |
| 2 | Écrire « fini quand » du côté de l'utilisateur | Les agents livrent ce qui est vérifié : avec l'oracle, le score frôle le maximum sur une démo, et la bibliothèque demandée reste morte ou absente. Demander des tests sans dire quoi vérifier ne change pas le succès (0 à 13 tâches sur 500, non significatif) | É | [2606.28430](https://arxiv.org/abs/2606.28430), [2602.07900](https://arxiv.org/abs/2602.07900) |
| 3 | Fournir une vérification qui répond oui ou non, et en exiger la preuve | « All tests pass » seul ne prouve presque rien. Les prompts qui donnent un indice de vérification sont ceux dont le code est adopté (association, sur 265 échanges liés à des PR) | A, É | [Claude Code](https://code.claude.com/docs/en/best-practices), [2606.19644](https://arxiv.org/abs/2606.19644) |
| 4 | Laisser l'agent questionner ce qui manque | Les agents repèrent mal le flou ; l'échange gagne jusqu'à 74 %. Mieux viser, c'est le même taux avec 41 % de questions en moins | É | [Ambig-SWE](https://arxiv.org/abs/2502.13069), [2604.14624](https://arxiv.org/abs/2604.14624) |
| 5 | Faire lister les choix d'interprétation | pass@1 : +5,1 % sur DeepSWE, +7,1 % sur SWE-bench Pro difficile | É | [SatisFix](https://arxiv.org/abs/2611.16289) |
| 6 | N'écrire que ce que le dépôt ne dit pas | Un fichier de contexte n'améliore pas le succès et augmente le coût de plus de 20 % ; la vue d'ensemble du dépôt n'aide pas ; les consignes, elles, sont suivies | É | [AGENTS.md](https://arxiv.org/abs/2602.11988) |
| 7 | Peu de consignes, la principale d'abord | 68 % des consignes tenues quand il y en a 500, avec un biais vers les premières | É | [IFScale](https://arxiv.org/abs/2507.11538) |
| 8 | Mettre l'interdit absolu dans un hook | Les consignes d'un fichier de contexte se partagent nettement entre toujours suivies et jamais respectées | É, A | [2611.13709](https://arxiv.org/abs/2611.13709), [Claude Code](https://code.claude.com/docs/en/best-practices) |
| 9 | Ne pas demander plusieurs approches, une réflexion profonde ni de la certitude | Plusieurs approches : raisonnement ×2,4 à 7,4 pour un succès comparable, sur six modèles ouverts. Réflexion profonde : ×1,6 à 2,2. Certitude : ×1,3 à 1,9 et des revérifications de faits établis, jusqu'à une suite verte rejouée six fois. Un faux indice d'architecture multiplie la délibération par 4,2 | É | [2608.01347](https://arxiv.org/abs/2608.01347) |
| 10 | Retirer « double-check » et « vérifie à la fin » | Opus 5 vérifie seul ; la consigne coûte sans gain | A | [Opus 5](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-opus-5) |
| 11 | Régler l'effort plutôt qu'écrire « think hard » | Opus 5.5 démarre à `medium`, qui égale Opus 5 en `high`. `xhigh` est réservé aux gains mesurés | A | [Opus 5.5](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-opus-5-5) |
| 12 | Ni majuscules, ni « jamais » sans portée | L'emphase fait sur-appliquer. « never » se lit comme absolu, il faut écrire la portée et la raison. Compte : 8 « never » dans `plugins/counterproof/rules.md` | A | [Claude Code](https://code.claude.com/docs/en/best-practices), [Fable 5.2](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-fable-5-2) |
| 13 | Écrire précisément ce que tu approuves | Une règle d'approbation trop large retient la moitié des demandes de routine | A | [Fable 5.2](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-fable-5-2) |
| 14 | Dire que le code lui appartient quand tu veux qu'il restructure | Doublons rassemblés dans 75 % des essais contre moins de 10 %. Coûte 70 à 80 % de tokens en plus, avec des changements non demandés (mesuré sur Fable 5.2) | A | [Fable 5.2](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-fable-5-2) |
| 15 | Annoncer l'ambition, ou la borner | Sans consigne, Claude construit le plus petit, et Opus 5 étend parfois le périmètre. Sans planificateur, le générateur sous-dimensionne | A | [Claude Code](https://code.claude.com/docs/en/best-practices), [harnais](https://www.anthropic.com/engineering/harness-design-long-running-apps) |
| 16 | Séparer le juge de l'auteur | Un agent qui note son propre travail le loue même médiocre ; un évaluateur à part se règle bien plus facilement | A | [harnais](https://www.anthropic.com/engineering/harness-design-long-running-apps) |
| 17 | En revue, tout rapporter puis filtrer, avec « skip style » | « only report high-severity » est suivi à la lettre ; un relecteur trouve toujours quelque chose | A | [Opus 5](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-opus-5), [Claude Code](https://code.claude.com/docs/en/best-practices) |
| 18 | Mettre les documents longs en haut et la question en dernier | Jusqu'à 30 % de qualité en plus | A | [Bonnes pratiques](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/claude-prompting-best-practices) |
| 19 | Ni pourboire, ni menace, ni persona d'expert | Aucun effet significatif sur l'exactitude | É | [Rapport 3](https://arxiv.org/abs/2508.00614), [Rapport 4](https://arxiv.org/abs/2512.05858) |
| 20 | Relire avant d'envoyer | Les fautes de frappe dégradent surtout le raisonnement ; les langues très dotées, dont le français, résistent mieux (mesuré sur 18 modèles ouverts) | É | [MulTypo](https://arxiv.org/abs/2510.09536) |
| 21 | Ne pas exiger de plan ni de points d'étape en cours de route | Pour Codex, ces demandes peuvent arrêter le modèle avant la fin | E | [Codex](https://developers.openai.com/cookbook/examples/gpt-5/codex_prompting_guide) |
| 22 | Garder les consignes courtes, et passer le reste en skills | Le gonflement des consignes mène au « context rot ». En France, le guide CRAFT converge : contexte, demande, critère d'acceptation, format, réflexion | P | [Radar Thoughtworks 04/2026](https://www.thoughtworks.com/radar/languages-and-frameworks/github-spec-kit), [formation-claudecode](https://formation-claudecode.com/blog/comment-ecrire-bon-prompt-claude-code) |
