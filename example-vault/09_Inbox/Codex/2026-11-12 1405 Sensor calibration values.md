---
type: "inbox"
agent: "Codex"
kind: "memory"
status: "new"
description: "Calibration values for the garden soil moisture probe (dry and wet readings). Read before changing the sensor firmware."
model: "gpt-6.2-astra"
effort: "medium"
session: "example-task-0112"
created: "2026-11-12 14:05"
projects:
  - "[[Project Garden Sensor]]"
tags:
  - calibration
  - sensor
---

# Sensor calibration values

## Content
- Dry air reading: 3,120. Fully wet (in a glass of water): 1,410. Measured three times, spread under 1%.
- Map linearly to 0–100 % moisture. Values outside the range are clamped.
- Guess (not yet checked): readings may shift with soil temperature.

## Evidence
- Serial log `logs/calibration-2026-11-12.txt` in the sensor repository.
