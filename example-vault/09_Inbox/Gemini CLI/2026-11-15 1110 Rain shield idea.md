---
type: "inbox"
agent: "Gemini CLI"
kind: "decision"
status: "new"
description: Idea: put a rain shield over the probe # draft
model: "gemini-3-pro"
effort: "default"
session: "example-chat-0115"
created: "2026-11-15 11:10"
projects:
  - [[Project Garden Sensor]]
tags:
  - 2
---

# Rain shield idea (this note breaks three rules on purpose)

This note exists so `vault-lint` has something to catch in the example:
- the description is not quoted and contains ": " and " #", so YAML cuts it short;
- the project wikilink in YAML is not quoted;
- the tag `2` is a number only.

## Content
- A small plastic cover over the probe head might reduce the drift after rain (see the incident note).
