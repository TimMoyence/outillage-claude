---
type: regex
weight: 2
target: trace
arm: with-only
pattern: '^(?=([\s\S]*?(?="name\\?"\s*:\s*\\?"(?:(?:Edit|Write)\\?"\s*,\s*\\?"input\\?"\s*:\s*\{(?:\s*\\?"replace_all\\?"\s*:\s*\w+\s*,)?\s*\\?"file_path\\?"\s*:\s*\\?"[^"\\]*\/test\/[^"\\]*\.test\.mjs|Agent\\?"\s*,\s*\\?"input\\?"\s*:\s*\{(?:(?!"name\\?"\s*:)[\s\S]){0,20000}?counterproof:breaker))))\1"name\\?"\s*:\s*\\?"Agent\\?"'
---
