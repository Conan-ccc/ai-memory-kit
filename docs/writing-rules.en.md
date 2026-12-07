# Writing rules (pre-write checklist)

Applies to the writable areas: `09_Inbox`, `10_Worklog`, `11_Shared`. `vault-lint` checks most of it.

## Checklist
- [ ] Frontmatter starts at line 1 with `---`. Nothing above it, not even an empty line. *(lint: `frontmatter-not-first-line`)*
- [ ] YAML indent is two spaces, never tabs. *(lint: `yaml-tab-indent`)*
- [ ] Wikilinks inside YAML are double-quoted: `"[[Project Lighthouse]]"`. Unquoted, YAML reads them as nested lists. *(lint: `yaml-wikilink-unquoted`)*
- [ ] `description` exists and is double-quoted. Unquoted, a `: ` or ` #` inside cuts it short. *(lint: `description-unquoted`, `missing-description`)*
- [ ] Notes written by an agent carry `model` (exact model ID), `effort` (or `default`) and `session` (conversation or task ID). *(lint: `missing-model`, `missing-effort`, `missing-session`)*
- [ ] Dates are ISO 8601 (`YYYY-MM-DD`, times `YYYY-MM-DD HH:mm`), read from a clock right before writing. *(lint: `future-time`)*
- [ ] Tags are never just a number (`2`, `15`). *(lint: `numeric-tag`)*
- [ ] Location: memory → `09_Inbox/<agent>/`, work record → `10_Worklog/<agent>/YYYY-MM-DD.md`, long-lived docs → `11_Shared/`.
- [ ] File names contain no `#`, `[`, `]`, `^`, `|` or backtick: they break wikilinks.
- [ ] When you rename a note, fix the links that point to it.
- [ ] No passwords, tokens, API keys, one-time codes, card numbers.

## Fields
| Field | Where | Rule |
|---|---|---|
| `type` | all | `inbox`, `worklog`, `note`, `incident`, ... |
| `description` | inbox, shared | One or two sentences: what it is and when to read it. Agents decide from this whether to open the note. |
| `agent` / `author` | inbox / shared | Who wrote it. When present, lint asks for `model`, `effort`, `session`. |
| `model`, `effort`, `session` | notes written by agents | Lets a reviewer trace who wrote what and find the original conversation. |
| `kind` | inbox | `memory`, `decision`, `lesson`, `correction`, `handoff` |
| `status` | inbox | `new` → `merged` / `rejected` (merge step); handoff `new` → `done` (receiver) |
| `to` | handoff | Receiving agent (and machine if it matters) |
| `corrects` | correction | Quoted wikilink to the note being corrected |
| `projects` | inbox, shared | Quoted wikilinks to project pages |

Worklogs have no per-entry frontmatter (many sessions append to one daily file). Each entry instead has one line:
`- session · model · effort: <id> · <model> · <effort>` *(lint: `worklog-missing-meta`)*

## Good and bad descriptions
- Good: `description: "Correction: the preview server port is 4173, not 8080. Read before touching deploy scripts."`
- Bad: `description: "note"` (says nothing)
- Bad: `description: Deploy: port` (unquoted `: ` breaks YAML)

## Lint rules that are not about a single note
| Rule | Meaning |
|---|---|
| `inbox-stale-new` | an inbox note stayed `new` longer than `staleDays`: the merge step is behind |
| `handoff-open` | a handoff is still open (info, or warn after `staleDays`) |
| `handoff-close-candidate` | a handoff is open longer than `handoffCloseDays`: close it or continue it in a new note |
| `sync-conflict-copy` | a file-sync conflict copy exists; compare and merge or delete |
| `inbox-no-status`, `inbox-no-kind` | inbox note without `status` or `kind` |

Notes created before `lint.rulesSince` only get `info` for missing fields, so adopting the rules in an old vault does not bury real problems.
