---
type: "inbox"
agent: "" # who writes this note, e.g. Claude Code | Codex | Gemini CLI
kind: "memory" # memory | decision | lesson | correction | handoff
to: "" # handoff target agent (leave empty otherwise); add the machine if it matters
status: "new" # new -> merged | rejected (merge step); handoff: new -> done (receiver)
description: "" # one or two sentences: what this is and when to read it (always double-quoted)
model: "" # exact model ID of the writer
effort: "" # low | medium | high | default
session: "" # conversation / task ID, so the original can be found again
created: "{{date:YYYY-MM-DD}} {{time:HH:mm}}"
projects:
  - "[[Project Name]]"
---

# Title

## Content
- What to remember or hand over. Mark facts, guesses and judgments as such.

## Evidence
- Conversation ID / file path / the user's own words
