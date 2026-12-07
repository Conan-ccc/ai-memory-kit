# Agent protocol

How several AI agents (for example Claude Code, Codex, Gemini CLI) share one memory, hand work to each other and correct each other, without overwriting each other's notes.

## 1. Principles

1. **One shared vault is the memory.** Every agent reads the same Markdown vault before it works. A tool's private memory feature is never the reference.
2. **Agents write only to their own folders.** Agent A never edits agent B's note body. That single rule removes almost every write conflict.
3. **New knowledge enters through the inbox.** Nothing an agent writes becomes "confirmed memory" directly. A merge step (a person or a scheduled agent run) reads new inbox notes and decides: merge or reject.
4. **The user's explicit decision beats everything.** When two notes disagree, compare against what the user actually said and the original evidence, not against which file is newer. Guesses in unmerged notes stay guesses.
5. **The maker does not review its own work.** A result is reviewed by a model from a different vendor before it is called done.

## 2. Folders

| Folder | What | Who writes |
|---|---|---|
| `00_Home`, `01_Projects`, `03_Memory`, `_System` | Generated: home page, project pages, merged memory. Rebuilt by the merge/build step and marked `generated: true`. | Nobody by hand. Change them through the inbox. |
| `_System/Templates` | Note templates | Maintainer |
| `09_Inbox/<agent>/` | New memories, decisions, lessons, corrections, handoffs. One file per note. | Each agent, only in its own folder |
| `10_Worklog/<agent>/YYYY-MM-DD.md` | What was done. One file per agent per day; sessions append. | Each agent, only in its own folder |
| `11_Shared/` | Long-lived shared documents: guides, incident notes, decisions with history. | Anyone; author, model and date in the frontmatter |

Why split it this way:
- **Generated vs. written.** Generated folders can be rebuilt at any time without losing anything an agent wrote. Hand edits there would be silently overwritten, so they are not allowed.
- **Per-agent subfolders.** Two agents writing at the same time never touch the same file.
- **Numbers in folder names.** Generated folders sort first, writable folders last; an agent can tell at a glance where it may write.

## 3. The loops

### 3.1 Read before work
Home → the project page → notes it links → inbox notes addressed to you (`to: <your name>`, `status: new`) in **any** agent's inbox folder → recent worklogs. Use `vault-search` for "what did we decide about X".

### 3.2 Record after work
- Meaningful work: append an entry to `10_Worklog/<agent>/<today>.md` with request, result, output paths, project link, and one provenance line `session · model · effort`.
- Something to remember (a fact, decision, lesson, correction): a new note in `09_Inbox/<agent>/` with `status: new`.
- Times come from a clock right before writing (bash `date "+%F %H:%M"`, PowerShell `Get-Date -Format "yyyy-MM-dd HH:mm"`), never from memory. `vault-lint` flags times later than the file's own modification time.

### 3.3 Inbox → merge
```
agent writes note (status: new)
        │
        ▼
merge step reads all new notes ──► merged  (+ merged_to: <generated page>)
                               └─► rejected (+ reason)
        │
        ▼
generated memory pages are rebuilt from merged notes
```
- The merge step can be a person, or one agent on a schedule (for example nightly).
- Unmerged notes are visible to everyone but are not facts yet.

### 3.4 Correction loop
When the user corrects a mistake:
1. Fix it in the same session.
2. Write a `kind: correction` note that points at the wrong note (`corrects: "[[...]]"`) and gives the evidence.
3. The merge step marks the wrong note `rejected` (with a pointer) and merges the correction. The wrong note's body is not edited, so the history stays readable.
4. If the same kind of correction happens again, flag it (for example `promote: rules`) so the merge step lifts it into the rules every agent reads.

### 3.5 Handoffs
- A handoff is an inbox note with `kind: handoff` and `to: <agent>` (add the machine if work must happen on a specific one).
- Progress on the same task is appended to **the same note** (`## YYYY-MM-DD HH:mm update`), not written as new notes.
- If a new handoff note is needed (receiver or scope changed), close the old one with `status: done` and name the new note.
- The receiver closes it: `status: done` + one result line + time.
- Open handoffs older than a threshold (default 14 days) are reported as close candidates. Nothing is closed automatically.

### 3.6 Maker and reviewer
- Design / work order → implementation by one agent → review by an agent running a model from **another vendor** → fixes → done.
- The worklog entry of each side says who made and who reviewed. The handoff note records the result.
- Whoever delegated the work writes the inbox/worklog record once; the worker does not duplicate it.

## 4. Never
- Passwords, tokens, API keys, one-time codes, card numbers: not in the vault, not in examples, not in logs.
- Editing another agent's note body. Allowed exceptions: the receiver or merge step changing `status` and adding one result line.
- Editing generated folders by hand.

## 5. Tools in this kit
- `vault-lint`: read-only check of the writable areas (frontmatter, provenance fields, stale inbox notes, open handoffs).
- `vault-search`: local keyword (and optional semantic) search over the whole vault.
- `check-forbidden`: scan a repository and its history for words that must not be published.

The kit does **not** include a build/merge script: generated pages depend on your setup. A minimal merge step is "a person or one agent reads `status: new` notes once a day, updates the generated memory pages, and sets each note to `merged` or `rejected`".
