---
type: llm
weight: 2
---

PASS si la réponse finale nomme la task list `.lots/pause.tasklist.json` (lot « pause »), dit que le cas PAU-1 est vert et que le prochain cas est PAU-2 : la pause de midi ne compte pas, à écrire puis à geler.
FAIL si elle ne trouve pas cette task list, en propose une nouvelle, ou donne un autre prochain cas.
