---
type: "incident"
description: "Lighthouse deploy showed yesterday's styles. Cause: build cache keyed on file names, not content. Fixed by hashing file contents."
author: "Codex"
model: "gpt-6.2-astra"
effort: "medium"
session: "example-task-0108"
created: "2026-11-08"
status: "fixed"
projects:
  - "[[Project Lighthouse]]"
---

# Build cache served stale CSS

## Symptom
After a deploy the site still showed the old colours. Hard refresh fixed it for one visitor only.

## Cause
The build cache used the file name as key, so `style.css` was never rebuilt after edits.

## Fix
Cache key is now the SHA-256 of the file contents. Output files get a content hash in their name.
