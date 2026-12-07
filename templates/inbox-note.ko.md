---
type: "inbox"
agent: "" # 쓰는 에이전트, 예: Claude Code | Codex | Gemini CLI
kind: "memory" # memory | decision | lesson | correction | handoff
to: "" # 인계 대상 에이전트 (없으면 빈칸). 특정 PC면 PC까지
status: "new" # new -> merged | rejected (병합 단계), 인계는 new -> done (받는 쪽)
description: "" # 한두 문장: 무엇이고 언제 읽는지 (항상 큰따옴표)
model: "" # 작성 모델 ID
effort: "" # low | medium | high | default
session: "" # 대화·작업 ID (원문 추적용)
created: "{{date:YYYY-MM-DD}} {{time:HH:mm}}"
projects:
  - "[[프로젝트 이름]]"
---

# 제목

## 내용
- 기억하거나 넘길 것. 사실·추정·판단을 구분한다.

## 근거
- 대화 ID / 파일 경로 / 사용자 발언
