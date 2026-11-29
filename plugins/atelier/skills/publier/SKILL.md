---
name: publier
description: Mettre en production ce qui est livré, sans rien oublier. À utiliser pour « commit, push, PR », « rends-le public », « publie », « prépare la mise en production », « écris le mail de déploiement », ou un inventaire de ce qui part. Revalide le diff complet, commite par lots, pousse et ouvre la PR quand le dernier message de l'humain le demande, dresse l'inventaire à 100 % de origin/main à HEAD, puis écrit le mail de mise en production visuel, sans jargon, lisible dans Outlook. N'écrit aucun code produit : un écart trouvé part dans livrer.
argument-hint: "[branche ou PR] [destinataires du mail]"
---

# publier

Tu publies ce que livrer a livré. `~/.claude/CLAUDE.md` et le `CLAUDE.md` du dépôt s'appliquent ; **lis `.claude/publier.md` du dépôt s'il existe** : charte du mail (couleurs, briques, exemples), destinataires, branches de mise en production. Il l'emporte sur cette skill.

## État au lancement

!`git fetch -q 2>/dev/null; git status -sb 2>/dev/null | head -20; git log --oneline origin/main..HEAD 2>/dev/null | head -40; true`

## 1. Revalider le diff complet

Le graphe d'abord : index frais (la ligne du graphe du contexte de session ; en retard, sa commande), puis `detect_changes` du MCP gitnexus en `scope: "compare"`, `base_ref: "origin/main"`, `repo` à la racine du dépôt. Il nomme chaque symbole touché et chaque processus qu'il traverse ; chaque processus se lit, et chaque appelant que `impact` nomme hors du diff se justifie. Lis ensuite `git diff origin/main...HEAD` en entier, fichiers non suivis compris : fonctionnalités terminées, simplicité, responsabilités claires, logique métier unique entre front et back, échanges par routes typées par un contrat généré (`shape_check` et `api_impact` pour chaque route touchée). `semgrep scan --config p/default --metrics=off --json --output <scratchpad>/semgrep.json` sur les fichiers du diff : chaque constat se lit dans son code, et celui qui tient est un écart. Cherche les duplications sémantiques au-delà du texte : `query` par le sens pour chaque fonction ou calcul né du diff, puis la commande de doublons du dépôt, sinon une normalisation de l'AST. Chaque écart est un lot de `atelier:livrer`, qui le grave et le corrige avant que publier reprenne ; publier ne corrige rien lui-même. Les task lists entièrement livrées n'existent plus ; une task list encore ouverte bloque la publication du lot qu'elle porte.

## 2. Commiter, pousser, ouvrir la PR

- La suite complète du dépôt passe dans la commande du commit, devant lui. Un commit par lot global, qui nomme ses chemins et les morceaux d'une voisine qu'il embarque.
- Push et PR partent avec `PUSH_DEMANDE=1`, seulement si le dernier message de l'humain les demande ; sinon le rapport donne le SHA et l'avance sur l'amont.
- La description de la PR reprend l'inventaire du point 3, avec ses preuves.

## 3. Inventaire à 100 %

- Liste chaque nouveauté visible par un utilisateur entre ce que voient les lecteurs (`origin/main`) et ce qui part (`HEAD`) : écrans, gestes, libellés, messages, retraits. Chacune porte sa preuve : `fichier:ligne` à `HEAD`, ou sur `origin/main` pour un retrait.
- Le 100 % se mesure sur le graphe : chaque processus que `detect_changes` du point 1 donne comme touché a sa nouveauté, ou une ligne qui dit pourquoi l'utilisateur n'en voit rien.
- Range chacune : **HISTOIRE** (elle change la façon de travailler ou de décider) ou **MÉNAGE** (simplification, finition).
- Le tableau nouveauté → preuve → rang → place (mail ou page complète) se montre à la fin du rapport : aucune ligne vide.

## 4. Le mail de mise en production

Le mail annonce, il n'inventorie pas. L'inventaire du point 3 nourrit la PR et la page complète des nouveautés ; le mail n'en montre que le meilleur, pour qu'un lecteur pressé, qui n'a jamais vu le logiciel, le lise en entier et passe à l'action. (Tim, 2026-11-27, après un mail de 145 lignes et un PDF de 25 pages que personne n'avait envie de lire.)

**Le choix**

- Trois nouveautés au plus, prises parmi les HISTOIRE, classées par ce qu'elles changent pour le dirigeant ou l'expert. Une mise en production sans nouveauté visible n'a pas de mail.
- Tout le reste tient en une ligne au nombre exact : « Et N autres améliorations », avec le lien vers la page complète que nomme `.claude/publier.md`. Tant que cette page n'est pas en ligne, elle part en PDF joint qui en reprend la forme : une couverture aux trois nouveautés et aux questions cliquables, puis une page par question du lecteur avec son schéma dessiné, une phrase par changement et un retour au sommaire (Tim, 2026-11-27). Jamais de liste de changements dans le mail, jamais d'étiquette NOUVEAU, AMÉLIORÉ ou CORRIGÉ.
- Aucune section « Bientôt », sauf demande de l'humain : alors une ligne, sans date.

**La forme**

- Deux minutes de lecture au plus : 300 mots, légendes comprises, comptés sur le texte visible et donnés dans le rapport.
- Le mail raconte une scène, pas un catalogue : le client du lecteur en héros, la question qui l'inquiète, le logiciel qui révèle, une chute qui donne envie. Chaque nouveauté est un moment horodaté de la scène, avec son écran redessiné, le chiffre qui frappe en grand et les répliques en bulles. Il est signé de l'équipe, au nom de la marque. (Tim, 2026-11-27, après un mail en trois blocs « trop IA like […] pas de storytelling, pas de joie et d'envie de cliquer ».)
- Objet : la question que se pose le client du lecteur, ou le bénéfice n° 1, 60 caractères au plus. Pré-en-tête : la promesse, en une ligne. Ni remerciements, ni frise du parcours.
- Les phrases ont pour sujet « vous » ou « votre client », vingt mots au plus. Chaque réplique reste juste pour un comptable : une facture qui rapporte ne dit pas que l'entreprise gagne, un tarif conseillé comprend les fournitures.
- Le visuel redessine en cellules l'objet réel qui change, avec la géométrie, les libellés et les couleurs lus dans le composant : il reste lisible quand Outlook coupe les images. Une capture réelle n'entre que comme image hébergée avec texte alternatif. L'avant / après est réservé à une refonte d'écran ; un retrait se montre barré à l'endroit où il vivait.
- Un seul fil d'exemple d'un bout à l'autre : un client, ses chiffres annoncés « Exemple », qui se recoupent et suivent le calcul réel de l'application. Tout le reste est un fait prouvé.
- Le mail finit sur un seul geste : un bouton de deux à cinq mots qui mène à la nouveauté n° 1, puis une signature joignable.

**Lecture, pour qui ne connaît pas le logiciel**

- Zéro jargon : ni code, ni N-1, staging, migration, PR, verdict. « l'année dernière », « votre objectif du jour », « mieux que prévu ». Un écran ne se nomme qu'avec ce qu'il permet de faire.

**Code couleur** : celui de `.claude/publier.md`, une couleur pour un seul sens dans tout le mail (maintenant, mieux, moins bien, avant ou retiré, reste à faire). Une teinte de l'écran réel se traduit dans ce code. Une légende en pastilles précède toute image qui mélange plusieurs couleurs.

**Outlook** (collé dans Outlook web, lu dans Outlook Windows)

- Couleur, bordure et arrondi se posent sur un `<td>` : `bgcolor` et `background-color`, `border`, `border-radius`. Ni `<span>`, ni `<div>`, ni `inline-block`.
- Une barre : des cellules de largeur fixe dans une table de largeur fixe ; une barre verticale : `height`, `line-height`, `font-size:1px`, dans cet ordre. Une marque (rond, croix, icône) vit dans sa propre table de largeur fixe.
- Le sens ne dépend ni des tailles ni des arrondis. Table racine à `width="100%"` plafonnée par `max-width:640px`, colonnes en pourcentages, marges intérieures comprises dans la largeur, styles en ligne, accents en entités, fichier 100 % ASCII.
- Les briques et les mails d'exemple que nomme `.claude/publier.md` inspirent la forme ; ils ne se recopient pas.

**Tests avant livraison** (un échec réécrit le mail)

- Compte : 300 mots au plus, trois nouveautés au plus, aucune pièce jointe hors le PDF de la page complète, un seul bouton.
- Titres seuls : l'objet, les moments de la scène et le titre de l'appel suffisent pour savoir quoi essayer.
- Néophyte : un agent neuf, qui n'a que le texte visible et joue un expert-comptable, redit l'histoire, les nouveautés et le geste attendu, et ne trouve aucune phrase fausse ; on corrige et on relance un agent neuf jusqu'à zéro faux.
- Images coupées : sans aucune image, le mail reste complet.
- Chaque « avant » lu sur `origin/main` (`git show origin/main:<fichier>`), chaque « après » à `HEAD`, le jour même.
- `grep -c '<span\|<div'` rend 0 ; `LC_ALL=C grep -c '[^ -~]'` rend 0.
- Le mail s'ouvre dans Chrome par l'extension (servi en local, elle refuse `file://`), se regarde de haut en bas dans des cadres de 360, 480, 600, 800 et 1 280 px (la fenêtre de l'extension ne se redimensionne pas) : à chaque largeur, ni défilement horizontal ni élément hors du cadre. Le PDF joint se regarde page par page, sans titre orphelin en bas de page.

## Rapport

```text
Publié     : <branche> · <sha> · <avance sur l'amont> | PR <url> | état local seulement
Suite      : <commande> → EXIT=0, n passed
Inventaire : <n> nouveautés · <h> histoires · <m> ménage · tableau ci-dessous
Mail       : <chemin du fichier> · <mots> mots · <k> nouveautés · span/div 0 · non-ASCII 0 · vu dans Chrome
Page       : <lien de la page complète des nouveautés> · <N> lignes
```
