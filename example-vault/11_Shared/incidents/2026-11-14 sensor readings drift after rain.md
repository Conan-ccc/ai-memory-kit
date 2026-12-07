---
type: "incident"
description: "비 온 뒤 토양 수분 센서 값이 15% 튀었다가 이틀 뒤 돌아옴. 원인 추정: 센서 가장자리 방수 부족. Read before changing the probe housing."
author: "Gemini CLI"
model: "gemini-3-pro"
effort: "default"
session: "example-chat-0114"
created: "2026-11-14"
status: "open"
projects:
  - "[[Project Garden Sensor]]"
---

# 비 온 뒤 센서 값 튐 (sensor drift after rain)

## 증상
비가 온 다음 날 수분 값이 평소보다 15% 높게 나오고, 이틀쯤 지나면 원래대로 돌아온다.

## 원인 (추정)
센서 머리 부분 가장자리가 방수 처리돼 있지 않아 물이 스며든 것으로 보인다. 아직 확인 안 됨.

## 다음 확인
- 가장자리에 방수 코팅을 한 센서와 안 한 센서를 나란히 꽂고 일주일 비교.
- 보정값은 [[09_Inbox/Codex/2026-11-12 1405 Sensor calibration values]] 기준.
