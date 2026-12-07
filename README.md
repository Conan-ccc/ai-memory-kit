# ai-memory-kit

[English](README.en.md) · 한국어

여러 AI 에이전트(Claude Code, Codex, Gemini CLI 등)가 **하나의 Markdown 볼트를 공용 기억으로 쓰고**, 서로 일을 넘기고, 실수를 정정하고, 만든 쪽과 검토하는 쪽을 나누는 구조를 그대로 가져다 쓸 수 있게 만든 키트다. Obsidian으로 열어도 되고 그냥 폴더로 써도 된다.

들어 있는 것:
- 볼트 폴더 구조와 그 이유 ([docs/protocol.ko.md](docs/protocol.ko.md))
- 인박스·작업로그 템플릿과 frontmatter 규칙 ([templates/](templates/), [docs/writing-rules.ko.md](docs/writing-rules.ko.md))
- 에이전트 지침에 붙여 넣을 블록 ([templates/agent-instructions.md](templates/agent-instructions.md))
- `vault-lint`: 쓰기 영역 위생 점검 (Node, 의존성 없음, 읽기 전용)
- `vault-search`: 로컬 검색 (Python 표준 라이브러리만, 선택으로 의미 검색)
- `check-forbidden`: 공개 전에 저장소와 커밋 이력에서 개인정보·비밀정보 낱말 검사
- 가짜 데이터로 만든 예시 볼트 ([example-vault/](example-vault/)): 에이전트 3개, 인박스·작업로그·정정·인계·사고 기록

## 구조

![구조도](docs/architecture.svg)

```mermaid
flowchart LR
  subgraph Agents[에이전트]
    A[Agent A<br/>예: Claude Code]
    B[Agent B<br/>예: Codex]
    C[Agent C<br/>예: Gemini CLI]
  end
  subgraph Vault[공용 볼트]
    subgraph W["쓰기 영역: 각자 자기 하위 폴더"]
      I[09_Inbox/에이전트<br/>기억·결정·교훈·정정·인계]
      L[10_Worklog/에이전트<br/>날짜별 작업 기록]
      S[11_Shared<br/>안내서·사고 기록]
    end
    subgraph G["생성물: 손으로 고치지 않음"]
      H[00_Home]
      P[01_Projects]
      M[03_Memory<br/>확정 규칙]
    end
  end
  Merge[병합 단계<br/>사람 또는 정기 실행 에이전트]
  A & B & C -->|쓰기| W
  G -->|일하기 전에 읽기| Agents
  I -->|"status: new"| Merge
  Merge -->|"merged / rejected"| G
  A -.->|"만든 쪽 ≠ 검토 쪽"| B
```

핵심 규칙 다섯 가지 (자세히는 [프로토콜](docs/protocol.ko.md)):
1. 공용 볼트 하나가 기억이다. 도구별 메모리는 기준이 아니다.
2. 에이전트는 자기 폴더(`09_Inbox/<나>`, `10_Worklog/<나>`)와 `11_Shared`에만 쓴다. 남의 노트 본문은 고치지 않는다.
3. 새 지식은 인박스(`status: new`)로 들어오고, 병합 단계가 `merged`나 `rejected`로 정한다. 생성물 폴더는 병합 결과로만 바뀐다.
4. 사용자가 정정하면 `kind: correction` 노트로 틀린 노트를 가리킨다. 틀린 노트는 지우지 않고 `rejected`로 남겨 이력이 보이게 한다.
5. 만든 쪽과 검토하는 쪽은 다른 회사 모델로 둔다.

## 설치

필요한 것:
- Node.js 18 이상 (`vault-lint`, `check-forbidden`)
- Python 3.10 이상 (`vault-search`). Python에 연결된 SQLite가 FTS5와 trigram 토크나이저를 지원해야 한다(SQLite 3.34 이상 빌드). python.org 배포판과 대부분의 최신 Linux·macOS 배포판에 들어 있다. 없으면 `index`가 SQLite 원래 오류와 함께 멈춘다.
- 선택: 의미 검색을 쓰려면 `pip install fastembed numpy` (처음 색인할 때 다국어 모델 약 1GB를 내려받는다)

```bash
git clone <저장소 URL> ai-memory-kit
cd ai-memory-kit
```

추가로 설치할 패키지는 없다. 명령을 어디서든 쓰고 싶으면 `bin/`을 PATH에 넣는다(`vault-lint`, `vault-search`; Windows는 `.cmd`).

## 빠른 시작 (예시 볼트)

저장소 루트에서 실행한다. 설정 파일 `memory-kit.config.json`이 예시 볼트를 가리킨다. Windows에서 `python`이 안 되면 `py -3`을 쓴다.

```bash
# 1. 볼트 점검 (예시 날짜를 고정해서 결과가 늘 같게)
node tools/vault-lint.mjs --today 2026-11-20

# 2. 검색 색인 만들기 (example-vault/.vault-search/index.db)
python tools/vault_search.py index

# 3. 검색
python tools/vault_search.py search "preview port"
python tools/vault_search.py search "센서 방수" --scope incidents
python tools/vault_search.py search "battery" --json
python tools/vault_search.py status
```

`search`는 생략해도 된다: `python tools/vault_search.py "preview port"`.

예상 결과:
- lint: `errors 3 · warnings 4`. 일부러 규칙 세 개를 어긴 노트(`09_Inbox/Gemini CLI/... Rain shield idea.md`), 출처 줄이 빠진 작업로그 항목 하나, 오래 `new`로 남은 인박스 둘, 열린 인계 하나가 나온다.
- `"preview port"`: 정정 노트(`Deploy port is 4173 not 8080`)가 1위, 반려된 옛 교훈이 2위.
- `"센서 방수" --scope incidents`: 한국어 사고 기록이 나온다. 기본 범위(`general`)는 `incidents` 범위 노트를 빼고 색인 노트만 남기므로, 같은 질문을 범위 없이 하면 결과가 없다.

`--today`를 빼면 오늘 날짜 기준으로 처리 안 된 인박스(`new`)와 열린 인계의 경과 일수를 센다. 그래서 예시의 `new` 노트와 열린 인계가 오래된 것으로 나온다(`merged`·`rejected`·`done` 노트는 대상이 아니다). `--strict`를 주면 오류가 있을 때 종료 코드 1을 돌려 CI에 쓸 수 있다.

## 내 볼트 시작하기

1. 볼트 폴더를 만든다: `00_Home`, `01_Projects`, `03_Memory`, `09_Inbox/<에이전트>`, `10_Worklog/<에이전트>`, `11_Shared`, `_System/Templates`.
2. `templates/`의 템플릿을 `_System/Templates`에 복사한다(한국어판은 `.ko.md`).
3. `memory-kit.config.json`을 복사해 `vault`를 내 볼트 경로로 바꾸고 `lint.rulesSince`를 오늘 날짜로 둔다. 실행할 때 `--config <파일>`이나 환경변수 `AMK_CONFIG`로 지정한다. 볼트만 바꾸려면 `--vault <폴더>`나 `AMK_VAULT`.
4. 각 에이전트 지침 파일(CLAUDE.md, AGENTS.md 등)에 [templates/agent-instructions.md](templates/agent-instructions.md)를 붙여 넣는다.
5. 병합 단계를 정한다. 가장 단순한 형태: 하루 한 번 사람이나 에이전트 하나가 `status: new` 노트를 읽고 `03_Memory`를 고친 뒤 노트를 `merged`/`rejected`로 바꾼다. 볼트가 커지면 `vault-search index`를 같은 때 돌린다.

## 설정 (`memory-kit.config.json`)

| 키 | 뜻 |
|---|---|
| `vault` | 볼트 경로 (설정 파일 위치 기준 상대경로 가능) |
| `areas.inbox` / `worklog` / `shared` | 쓰기 영역 폴더 이름 |
| `lint.rulesSince` | 이 날짜 전 노트는 빠진 필드를 `info`로만 알림 |
| `lint.staleDays` | 인박스 `new`가 이 일수를 넘으면 경고 |
| `lint.handoffCloseDays` | 열린 인계가 이 일수를 넘으면 닫기 후보 |
| `lint.worklogMetaLabel` | 작업로그 출처 줄 표기 (기본 `session · model · effort`) |
| `search.db` | 색인 파일 (볼트 기준 상대경로, 점 폴더라 볼트 검색·Obsidian에서 빠짐) |
| `search.skipDirs` | 색인하지 않을 폴더 이름 |
| `search.downrank`, `downrankFactor` | 순위를 낮출 경로(날짜별 기록 등)와 배율 |
| `search.scopes` | 이름 붙인 검색 범위. 기본 검색에서는 빠지고 `--scope <이름>`으로만 찾음 |
| `search.keepInGeneral` | 범위 안이지만 기본 검색에도 남길 노트(색인·허브) |
| `search.model` | 의미 검색 모델 (`index --semantic`일 때만) |

`--config`나 `AMK_CONFIG`로 지정한 설정 파일이 없거나, 볼트 경로가 폴더가 아니면 두 도구(`vault-lint`, `vault-search`) 모두 오류(종료 코드 2)로 멈춘다. 다른 볼트를 조용히 검사하지 않게 하려는 것이다.

쓰기 영역 이름(`areas`)을 바꾸면 함께 고칠 곳: `search.downrank`, `search.scopes`, `search.keepInGeneral`의 경로, 에이전트 지침 블록(`templates/agent-instructions.md`)의 폴더 이름, 템플릿 안내 문구.

## 검색 방식

- 단어 검색: SQLite FTS5 trigram. 한국어·영어를 형태소 분석 없이 찾는다. trigram이 못 잡는 두 글자 낱말은 부분 문자열로 따로 찾는다.
- 제목·설명에 질문 낱말이 있으면 가산, 날짜별 기록은 정리 노트보다 낮게.
- 의미 검색(선택): `python tools/vault_search.py index --semantic`. 두 결과를 RRF로 합친다. 다시 단어 검색만 쓰려면 `index --keyword`.
- 모두 로컬에서 돈다. 외부로 아무것도 보내지 않는다(의미 검색 모델을 처음 내려받을 때만 네트워크를 쓴다).

## 공개 전 검사 (`check-forbidden`)

공개하면 안 되는 낱말(실명, 개인 경로, 호스트명, 회사명 등) 목록은 그 자체가 개인정보라 **저장소 밖**에 둔다.

```bash
node tools/check-forbidden.mjs --words ../private/forbidden-words.txt --history
```

- 목록 형식: 한 줄에 하나, `#`은 주석, 일반 줄은 대소문자 무시 부분 일치, `/정규식/플래그`는 정규식.
- 기본 내장 패턴: 이메일(예시·noreply 주소 제외), 봇 토큰, GitHub 토큰, API 키, 개인 키 블록, `C:\Users\<이름>` 경로, UUID.
- 작업 트리(추적 + 무시 안 된 미추적 파일)와 파일 이름을 본다. `--history`면 브랜치·태그·원격에서 닿는 모든 객체를 본다: 파일의 모든 과거 버전(blob), 닿는 모든 커밋 트리에 있었던 모든 파일 이름, 모든 커밋의 메시지·작성자·커미터, 주석 태그 메시지. `--all-refs`는 도구 전용 ref까지 포함한다.
- 결과에는 위치(파일·커밋, 줄 번호)와 규칙만 나오고 파일 내용은 나오지 않는다. 위치의 파일 이름에 걸린 낱말도 `■`로 가려진다. 검사 로그를 남에게 보여 줘도 낱말이 새지 않는다.
- UTF-8과 UTF-16(BOM 있는) 텍스트를 읽고, 그 밖의 바이너리 파일은 이름만 본다. 목록에 잘못된 정규식이 있으면 줄 번호만 알리고 종료 코드 2로 멈춘다(항목 내용은 출력하지 않음).
- 찾은 게 없으면 종료 코드 0, 있으면 1.

## 폴더

```
memory-kit.config.json   설정 (예시 볼트를 가리킴)
tools/                   vault-lint.mjs, vault_search.py, check-forbidden.mjs, config.mjs
bin/                     PATH용 래퍼 (sh, cmd)
templates/               인박스·작업로그 템플릿(영/한), 에이전트 지침 블록
docs/                    프로토콜, 작성 규칙(영/한), 구조도
example-vault/           가짜 데이터 예시 볼트
```

## 라이선스

[MIT](LICENSE)
