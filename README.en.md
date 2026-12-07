# ai-memory-kit

English · [한국어](README.md)

A kit for letting several AI agents (Claude Code, Codex, Gemini CLI, ...) **use one Markdown vault as shared memory**, hand work to each other, correct each other's mistakes, and keep the maker and the reviewer separate. Open the vault in Obsidian or use it as a plain folder.

What is inside:
- Vault folder layout and why it is split that way ([docs/protocol.en.md](docs/protocol.en.md))
- Inbox and worklog templates with frontmatter rules ([templates/](templates/), [docs/writing-rules.en.md](docs/writing-rules.en.md))
- A block to paste into each agent's instruction file ([templates/agent-instructions.md](templates/agent-instructions.md))
- `vault-lint`: hygiene check of the writable areas (Node, no dependencies, read-only)
- `vault-search`: local search (Python standard library only, optional semantic search)
- `check-forbidden`: scan a repository and its commit history for personal or secret words before publishing
- An example vault with fake data ([example-vault/](example-vault/)): three agents, inbox notes, worklogs, a correction, handoffs, incident notes

## Architecture

![Architecture](docs/architecture.svg)

```mermaid
flowchart LR
  subgraph Agents
    A[Agent A<br/>e.g. Claude Code]
    B[Agent B<br/>e.g. Codex]
    C[Agent C<br/>e.g. Gemini CLI]
  end
  subgraph Vault["Shared vault"]
    subgraph W["Writable: each agent in its own subfolder"]
      I[09_Inbox/agent<br/>memory · decision · lesson · correction · handoff]
      L[10_Worklog/agent<br/>daily work log]
      S[11_Shared<br/>guides · incidents]
    end
    subgraph G["Generated: never edited by hand"]
      H[00_Home]
      P[01_Projects]
      M[03_Memory<br/>confirmed rules]
    end
  end
  Merge[Merge step<br/>a person or a scheduled agent]
  A & B & C -->|write| W
  G -->|read before work| Agents
  I -->|"status: new"| Merge
  Merge -->|"merged / rejected"| G
  A -.->|"maker ≠ reviewer"| B
```

Five core rules (details in the [protocol](docs/protocol.en.md)):
1. One shared vault is the memory. A tool's private memory is not the reference.
2. Agents write only to their own folders (`09_Inbox/<me>`, `10_Worklog/<me>`) and to `11_Shared`. Nobody edits another agent's note body.
3. New knowledge enters as inbox notes (`status: new`); a merge step marks them `merged` or `rejected`. Generated folders change only through merges.
4. When the user corrects something, a `kind: correction` note points at the wrong note. The wrong note is not deleted; it is set to `rejected`, so the history stays visible.
5. The maker and the reviewer run models from different vendors.

## Install

Requirements:
- Node.js 18+ (`vault-lint`, `check-forbidden`)
- Python 3.10+ (`vault-search`). The SQLite library linked into Python must support FTS5 with the trigram tokenizer (SQLite 3.34+ builds). python.org builds and most current Linux and macOS distributions have it; otherwise `index` stops with SQLite's own error.
- Optional, for semantic search: `pip install fastembed numpy` (the first semantic index downloads a ~1 GB multilingual model)

```bash
git clone <repository URL> ai-memory-kit
cd ai-memory-kit
```

Nothing else to install. To call the tools from anywhere, put `bin/` on your PATH (`vault-lint`, `vault-search`; `.cmd` versions for Windows).

## Quick start (example vault)

Run from the repository root. `memory-kit.config.json` points at the example vault. On Windows, use `py -3` if `python` does not work.

```bash
# 1. Check the vault (fixed date so the output is always the same)
node tools/vault-lint.mjs --today 2026-11-20

# 2. Build the search index (example-vault/.vault-search/index.db)
python tools/vault_search.py index

# 3. Search
python tools/vault_search.py search "preview port"
python tools/vault_search.py search "센서 방수" --scope incidents
python tools/vault_search.py search "battery" --json
python tools/vault_search.py status
```

`search` can be left out: `python tools/vault_search.py "preview port"`.

What you should see:
- lint: `errors 3 · warnings 4`: one note that breaks three rules on purpose (`09_Inbox/Gemini CLI/... Rain shield idea.md`), one worklog entry without a provenance line, two inbox notes left `new` too long, one open handoff.
- `"preview port"`: the correction note (`Deploy port is 4173 not 8080`) first, the rejected old lesson second.
- `"센서 방수" --scope incidents` ("sensor waterproofing"): the Korean incident note. The default scope (`general`) leaves out notes inside the `incidents` scope except the index, so the same query without `--scope` returns nothing.

Without `--today`, the ages of unprocessed inbox notes (`new`) and open handoffs are counted from today, so the example's `new` notes and open handoff show up as old (`merged`, `rejected` and `done` notes are not counted). `--strict` makes lint exit with code 1 when it finds errors (useful in CI).

## Start your own vault

1. Create the folders: `00_Home`, `01_Projects`, `03_Memory`, `09_Inbox/<agent>`, `10_Worklog/<agent>`, `11_Shared`, `_System/Templates`.
2. Copy the files in `templates/` to `_System/Templates` (Korean versions end in `.ko.md`).
3. Copy `memory-kit.config.json`, set `vault` to your vault path and `lint.rulesSince` to today. Point the tools at it with `--config <file>` or `AMK_CONFIG`. To switch only the vault: `--vault <dir>` or `AMK_VAULT`.
4. Paste [templates/agent-instructions.md](templates/agent-instructions.md) into each agent's instruction file (CLAUDE.md, AGENTS.md, ...).
5. Decide the merge step. Simplest version: once a day a person or one agent reads `status: new` notes, updates `03_Memory`, and sets each note to `merged` or `rejected`. Run `vault-search index` at the same time.

## Configuration (`memory-kit.config.json`)

| Key | Meaning |
|---|---|
| `vault` | Vault path (relative paths resolve from the config file's folder) |
| `areas.inbox` / `worklog` / `shared` | Writable area folder names |
| `lint.rulesSince` | Notes created before this date get only `info` for missing fields |
| `lint.staleDays` | Warn when an inbox note stays `new` longer than this |
| `lint.handoffCloseDays` | Open handoffs older than this are close candidates |
| `lint.worklogMetaLabel` | Label of the worklog provenance line (default `session · model · effort`) |
| `search.db` | Index file (relative to the vault; a dot folder, so Obsidian and the index ignore it) |
| `search.skipDirs` | Folder names that are not indexed |
| `search.downrank`, `downrankFactor` | Paths ranked lower (day logs etc.) and the factor |
| `search.scopes` | Named scopes: left out of the default search, searchable with `--scope <name>` |
| `search.keepInGeneral` | Notes inside a scope that stay in the default search (indexes, hubs) |
| `search.model` | Embedding model (only with `index --semantic`) |

If a config named with `--config` or `AMK_CONFIG` does not exist, or the vault path is not a folder, both tools (`vault-lint`, `vault-search`) stop with an error (exit code 2), so they never silently check another vault.

When you rename the writable areas (`areas`), also update: the paths in `search.downrank`, `search.scopes` and `search.keepInGeneral`, the folder names in the agent instruction block (`templates/agent-instructions.md`), and the template hints.

## How search works

- Keyword search: SQLite FTS5 with the trigram tokenizer, so Korean, Japanese, Chinese and English work without a word splitter. Two-character words, which trigram cannot match, are found with a substring scan.
- Query words in a note's title or description add a bonus; day logs rank below summary notes.
- Semantic search (optional): `python tools/vault_search.py index --semantic`. Both result lists are merged with reciprocal rank fusion. Back to keyword only: `index --keyword`.
- Everything runs locally. Nothing is sent anywhere (only the first semantic index downloads the model).

## Check before publishing (`check-forbidden`)

A list of words that must not be published (real names, personal paths, host names, employer ...) is personal data itself, so keep it **outside** the repository.

```bash
node tools/check-forbidden.mjs --words ../private/forbidden-words.txt --history
```

- List format: one entry per line, `#` comments, plain lines are case-insensitive substrings, `/regex/flags` lines are regular expressions.
- Built-in patterns: email addresses (example and noreply addresses allowed), bot tokens, GitHub tokens, API keys, private key blocks, `C:\Users\<name>` paths, UUIDs.
- Scans the working tree (tracked and non-ignored untracked files) and file names. With `--history` it scans every object reachable from branches, tags and remotes: every past version of every file (blob), every file name that existed in any reachable commit tree, every commit's message, author and committer, and annotated tag messages. `--all-refs` also includes tool-private refs.
- The report shows place (file or commit, line number) and rule only, never file content; matched words in file names are masked with `■`, so a scan log can be shared without leaking them.
- Reads UTF-8 and UTF-16 (with BOM) text; other binary files are checked by name only. An invalid regular expression in the list stops the scan with its line number and exit code 2 (the entry itself is not printed).
- Exit code 0 means nothing found, 1 means hits.

## Layout

```
memory-kit.config.json   configuration (points at the example vault)
tools/                   vault-lint.mjs, vault_search.py, check-forbidden.mjs, config.mjs
bin/                     PATH wrappers (sh, cmd)
templates/               inbox and worklog templates (en/ko), agent instruction block
docs/                    protocol, writing rules (en/ko), architecture diagram
example-vault/           example vault with fake data
```

## License

[MIT](LICENSE)
