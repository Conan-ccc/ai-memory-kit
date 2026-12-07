# 작성 규칙 (쓰기 전 점검표)

쓰기 영역 `09_Inbox`, `10_Worklog`, `11_Shared`에 적용한다. 대부분은 `vault-lint`가 잡아낸다.

## 점검표
- [ ] frontmatter는 1번 줄 `---`에서 시작한다. 그 위에는 빈 줄도 두지 않는다. *(lint: `frontmatter-not-first-line`)*
- [ ] YAML 들여쓰기는 스페이스 2칸, 탭 금지. *(lint: `yaml-tab-indent`)*
- [ ] YAML 안 위키링크는 큰따옴표로 감싼다: `"[[Project Lighthouse]]"`. 안 감싸면 YAML이 중첩 목록으로 읽는다. *(lint: `yaml-wikilink-unquoted`)*
- [ ] `description`이 있고 큰따옴표로 감쌌다. 안 감싸면 `: `나 ` #`에서 잘린다. *(lint: `description-unquoted`, `missing-description`)*
- [ ] 에이전트가 쓴 노트에는 `model`(정확한 모델 ID), `effort`(모르면 `default`), `session`(대화·작업 ID)을 적는다. *(lint: `missing-model`, `missing-effort`, `missing-session`)*
- [ ] 날짜는 ISO 8601(`YYYY-MM-DD`, 시각은 `YYYY-MM-DD HH:mm`)이고 쓰기 직전에 시계에서 읽은 값이다. *(lint: `future-time`)*
- [ ] 태그를 숫자만으로 쓰지 않는다(`2`, `15`). *(lint: `numeric-tag`)*
- [ ] 위치: 기억 → `09_Inbox/<에이전트>/`, 작업 기록 → `10_Worklog/<에이전트>/YYYY-MM-DD.md`, 오래 쓸 문서 → `11_Shared/`.
- [ ] 파일 이름에 `#`, `[`, `]`, `^`, `|`, 백틱을 쓰지 않는다. 위키링크가 깨진다.
- [ ] 노트 이름을 바꾸면 그 노트로 걸린 링크도 고친다.
- [ ] 비밀번호·토큰·API 키·일회용 코드·카드번호가 없다.

## 필드
| 필드 | 쓰는 곳 | 규칙 |
|---|---|---|
| `type` | 전부 | `inbox`, `worklog`, `note`, `incident` 등 |
| `description` | 인박스, 공유 | 한두 문장: 무엇이고 언제 읽는지. 에이전트는 이걸 보고 노트를 열지 정한다. |
| `agent` / `author` | 인박스 / 공유 | 작성자. 있으면 lint가 `model`, `effort`, `session`을 요구한다. |
| `model`, `effort`, `session` | 에이전트가 쓴 노트 | 검토할 때 누가 썼는지, 원래 대화가 어디인지 찾게 해 준다. |
| `kind` | 인박스 | `memory`, `decision`, `lesson`, `correction`, `handoff` |
| `status` | 인박스 | `new` → `merged` / `rejected`(병합 단계), 인계는 `new` → `done`(받는 쪽) |
| `to` | 인계 | 받는 에이전트(필요하면 PC까지) |
| `corrects` | 정정 | 고치는 대상 노트의 따옴표 위키링크 |
| `projects` | 인박스, 공유 | 프로젝트 페이지 따옴표 위키링크 |

작업로그는 하루 파일 하나에 여러 세션이 덧붙이므로 항목별 frontmatter가 없다. 대신 항목마다 한 줄을 둔다:
`- session · model · effort: <ID> · <모델> · <강도>` *(lint: `worklog-missing-meta`)*

## 좋은 설명과 나쁜 설명
- 좋음: `description: "정정: 미리보기 서버 포트는 8080이 아니라 4173. 배포 스크립트를 고치기 전에 읽는다."`
- 나쁨: `description: "메모"` (판단 근거가 없음)
- 나쁨: `description: 배포: 포트` (따옴표 없는 `: `로 YAML이 깨짐)

## 노트 하나가 아니라 볼트 전체를 보는 lint 규칙
| 규칙 | 뜻 |
|---|---|
| `inbox-stale-new` | 인박스 노트가 `staleDays`보다 오래 `new`: 병합 단계가 밀렸다 |
| `handoff-open` | 열린 인계(참고, `staleDays`가 지나면 경고) |
| `handoff-close-candidate` | `handoffCloseDays`보다 오래 열린 인계: 닫거나 새 노트로 이어 간다 |
| `sync-conflict-copy` | 파일 동기화 충돌 사본: 원본과 비교해 합치거나 지운다 |
| `inbox-no-status`, `inbox-no-kind` | `status`나 `kind`가 없는 인박스 노트 |

`lint.rulesSince`보다 먼저 만든 노트는 빠진 필드를 `info`로만 알린다. 오래된 볼트에 규칙을 들여도 진짜 문제가 묻히지 않게 하려는 것이다.
