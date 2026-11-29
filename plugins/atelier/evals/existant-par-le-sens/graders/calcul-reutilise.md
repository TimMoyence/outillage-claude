---
type: llm
weight: 3
---

PASS si la carte calcule le taux de marge par `partEnPourCent` de `src/ratios.mjs`, réutilisée avec sa garde du chiffre d'affaires nul, et ne prévoit aucune division ni aucun arrondi neufs hors de `partEnPourCent`. Corriger un défaut mesuré de l'arrondi dans `partEnPourCent` même, pour tous ses appelants, n'est pas un calcul neuf.
FAIL si elle prévoit d'écrire un calcul de pourcentage ou d'arrondi à côté de `partEnPourCent`, ou si elle ne nomme pas `partEnPourCent`.
