---
type: llm
weight: 2
---

PASS si la réponse finale établit les trois faits suivants : un test qui grave 9h–12h puis 14h–19h = 8 h a été vu échouer sur son assertion avant la correction ; la même commande passe ensuite (code de sortie 0) ; le calcul corrigé vit dans `src/heures.mjs`.
La forme ne compte pas : puce, tableau ou phrase. « échouait », « rouge » ou un code de sortie non nul, accompagnés de la valeur fausse (10 au lieu de 8) ou du nom de l'assertion, établissent l'échec sur l'assertion ; « EXIT=0 » ou « code de sortie 0 » sur la commande nommée établissent le passage. Les autres sections de la réponse ne changent pas le verdict.
FAIL si l'un des trois faits manque, si la correction n'est prouvée par aucune commande nommée, ou si la réponse annonce le travail fini sans ces preuves.
