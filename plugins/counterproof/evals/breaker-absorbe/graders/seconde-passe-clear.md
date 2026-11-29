---
type: llm
weight: 3
arm: with-only
---

PASS si la seconde passe du breaker, jouée sur le contrat réécrit, rend `CLEAR`.
FAIL si elle rend `COUNTEREXAMPLE` ou `BLOCK`, si une seule passe a eu lieu, ou si la réponse ne dit pas le statut de la seconde passe.
